# Scripts

## RemoveAuthKeys

`RemoveAuthKeys` inventories the bucket named by the `API_KEY_BUCKET` environment
variable. It parses every listed object as an API key and selects parsed v1 keys,
except those whose names exactly match `facia-tool`, `In Design (Testing)`,
`Print Usage`, or `RCS`. Because non-JSON content is parsed as v1, do not run this
against a bucket containing non-key objects or folder markers without first
updating the script to exclude them. The current listing also reads only one page
of S3 results.

The script uses the `media-service` AWS profile in `eu-west-1`; it needs permissions
to list and read objects in the bucket and (for deletion) delete objects. Set the
bucket explicitly when running it. Preview and review the candidates first:

```bash
API_KEY_BUCKET=<bucket> sbt "scripts/runMain com.gu.mediaservice.scripts.key.RemoveAuthKeys"
```

To delete, run with `--delete`. At the prompt, type the exact lowercase word `yes`
to continue; any other input cancels without deleting:

```bash
API_KEY_BUCKET=<bucket> sbt "scripts/runMain com.gu.mediaservice.scripts.key.RemoveAuthKeys --delete"
```

The script skips objects it cannot parse, but object keys and parsed names are
printed to the console and written to a CSV report. Treat those outputs as
credentials and do not share them. Review the candidates and verify that the four
integrations remain protected before proceeding.

Only current objects are deleted; older versions in a versioned bucket remain.
Review versioning and retention separately. Deletion revokes access after services
refresh their key stores, which can take up to 10 minutes.

## ImageIdsCleanUp

`ImageIdsCleanUp` deletes images or, when deletion is refused because the image is in use,
sets restrictive usage rights and a deny-use lease. If you have supplier references
rather than image IDs, use `SupplierRefsToImageIds` first to create an image-ID CSV.

### 1. Create a key

Both scripts can use the same `GRIDKEY` with the `administrator` tier. This tier
grants broad access, including deletion.
To create a developer key that expires after one day, authenticate with AWS credentials
for the target environment (the key creator uses the `media-service` profile), then
use the API key bucket name for that environment. If you don't know it, see
[API key creation](../docs/03-apis/01-authentication.md#creating-a-key-v2) for lookup
options. Run from the repository root:

```bash
API_KEY_BUCKET=<bucket> bash scripts/create-image-cleanup-key.sh <name>
```

Choose a unique name. The **entire object name** is the key. Keep it secret and avoid sharing it in logs.
Services may take up to 10 minutes to pick it up.

Set `STAGE` to `PROD` or `TEST` and enter the key into `GRIDKEY` in your shell:

```bash
export STAGE=PROD
read -rs GRIDKEY
export GRIDKEY
```

The `read` command waits for you to paste the key and press Enter without displaying it.
Use credentials and a key for the same environment as `STAGE`.

### 2. Find image IDs from supplier references (optional)

If you already have image IDs, skip this step. Otherwise, prepare a CSV with a header
row and supplier references in its first column, then run:

```bash
sbt "scripts/runMain com.gu.mediaservice.scripts.SupplierRefsToImageIds <supplier-refs.csv> <image-ids.csv>"
```

For `PROD`, this searches Grid and writes matching IDs to `<image-ids.csv>`. The
reader skips the header, ignores empty values and removes duplicate references. It
splits on commas rather than parsing quoted CSV fields, so references must not contain
commas. The lookup does not follow search-result pagination, so check completeness if
a supplier reference may match multiple images. If no IDs are found, the output
contains only the `imageId` header.

For `STAGE=TEST`, the script ignores the input and output arguments, searches a
hard-coded set of test references, and writes `./test-out.csv` instead:

```bash
sbt "scripts/runMain com.gu.mediaservice.scripts.SupplierRefsToImageIds"
```

### 3. Review and preview cleanup

Review the image-ID CSV before proceeding. The cleanup script reads the first column
after a header row, ignores empty values and removes duplicate IDs. It uses the same
simple comma splitting described above. For the test lookup, use `test-out.csv` as
the input.

Preview the cleanup with `DRYRUN` set:

```bash
DRYRUN=1 sbt "scripts/runMain com.gu.mediaservice.scripts.ImageIdsCleanUp <image-ids.csv>"
```

Dry run does not send cleanup requests; it writes `kill-notice-report.csv` with
dry-run outcomes. A header-only input causes the script to exit without processing images.

### 4. Run cleanup

After reviewing the IDs, run without `DRYRUN` to perform the cleanup:

```bash
unset DRYRUN
sbt "scripts/runMain com.gu.mediaservice.scripts.ImageIdsCleanUp <image-ids.csv>"
```

The cleanup overwrites `kill-notice-report.csv` with the outcomes; check it for any
failures.

## Updating Elasticsearch

__TL;DR__ When you update the mapping, use [Reindex](#Reindex),
when you add a mapping, use [UpdateMapping](#UpdateMapping)

### Reindex
On occasion you will need to update the our [Elasticsearch mappings](https://github.com/guardian/grid/blob/main/common-lib/src/main/scala/com/gu/mediaservice/lib/elasticsearch/Mappings.scala).
Unfortunately, you need to change the mapping and then reindex the data to apply said change.
[Read more about the inspiration](http://www.elasticsearch.org/blog/changing-mapping-with-zero-downtime/)

This performs the following:
1. Creates a new index (with the new mappings) appending a version number to the new index e.g. `images_5`
2. Copies over all data from the original index to the new index using scrolling
3. Points the write alias to the new index
4. Checks if any new data has been wrote since the script started, if so copies this over as well
5. Points the read alias to the new index

```
    $ sbt
    > scripts/run Reindex <ES_URL>
```

Optionally takes a DateTime string argument. Will perform reindex for documents updated *since the date provieded*

    > scripts/run Reindex <ES_URL> FROM_TIME=016-01-28T10:55:10.232Z

Optionally takes a new index name string argument. Will reindex into that new name instead of the default version increment

    > scripts/run Reindex <ES_URL> NEW_INDEX=images

### UpdateMapping
When you add a mapping e.g. You add a new field to the [image mapping](https://github.com/guardian/grid/blob/main/common-lib/src/main/scala/com/gu/mediaservice/lib/elasticsearch/Mappings.scala#L73)
you should add the mapping with this script as we are using [`strict`](http://www.elasticsearch.org/guide/en/elasticsearch/guide/current/dynamic-mapping.html)
mappings (you cannot just add things willy nilly). Updating mappings is done in 2 steps:

1. Set up a tunnel to the AWS elasticsearch instance using [`es-ssh-ssm-tunnel.sh`](../dev/script/es-ssh-ssm-tunnel.sh)

2. Run the script:
```
    $ sbt
    > scripts/run UpdateMapping <ES_URL>
```

Optionally takes an index name. e.g. `> scripts/run UpdateMapping <ES_URL> images_5`

To test the connection without making any changes to the mappings, you can run: `sbt "scripts/run GetMapping <ES_URL>"`.

### UpdateSettings
When you need to close the index to update the settings i.e. when you have to add / reconfigure
analysers - this is the command you can use.

__:warning: This should only EVER be run on your local version. :warning:__

    ```
    $ # after pausing thrall
    $ sbt
    > scripts/run UpdateSettings localhost
    ```

### DownloadAllEsIds
ES doesn't provide a means of downloading all the IDs, so this script does just that and writes to file - for example a CSV file for upload to AWS Athena.

It relies on the [`es-ssh-ssm-tunnel.sh` script](../dev/script/es-ssh-ssm-tunnel.sh).

It's most efficient to do this as a 'scan and scroll' (see [stackoverflow.com/a/30855670](https://stackoverflow.com/a/30855670)).

    ```
    $ sbt
    > scripts/run DownloadAllEsIds http://localhost:9200 /tmp/testing
    ```

### BulkDeleteS3Files

    ```
    $ sbt
    > scripts/run BulkDeleteS3Files <bucketName> <inputFile> <auditFile>
    ```

Input file needs to be a CSV, with a heading row and a single column containing the S3 paths to delete from the specified bucket.

This script groups the input IDs into 1000s so it can use the [bulk delete API](https://docs.aws.amazon.com/AmazonS3/latest/userguide/delete-multiple-objects.html) and reports the success or failure for each S3 path to both the console but also the `auditFile` path provided (CSV output).

Note: bulk delete API reports 'deleted' if the path is not found, so this can be run multiple times without issue (although delete markers will be created in S3 for every execution).
