# Scripts

## ImageIdsCleanUp

`ImageIdsCleanUp` deletes images or, when deletion is refused because the image is in use,
sets restrictive usage rights and a deny-use lease. It requires a `GRIDKEY` with
`grid_access`, `edit_metadata`, `delete_image` and `delete_crops_or_usages`.

To create a developer key that expires after one day, authenticate with AWS credentials
for the target environment (the key creator uses the `media-service` profile), then run
from the repository root:

```bash
API_KEY_BUCKET=<bucket> bash scripts/create-image-cleanup-key.sh <name>
```

Use a name containing letters, digits, dots, underscores or hyphens, starting with a
letter or digit. The helper uploads the key directly to the specified bucket using
`CreateKeyV2`, equivalent to:

```bash
API_KEY_BUCKET=<bucket> sbt "scripts/runMain com.gu.mediaservice.scripts.key.CreateKeyV2 \
  --name=<name> \
  --type=developer \
  --permissions=grid_access,edit_metadata,delete_image,delete_crops_or_usages \
  --expiry=day"
```

See [API key creation](../docs/03-apis/01-authentication.md#creating-a-key-v2) for finding
the bucket. Use the generated S3 object name as `GRIDKEY`; services may take up to
10 minutes to pick up the new key. Keep it secret.

Set `GRIDKEY` and `STAGE` (`PROD` or `TEST`) in your environment, then first run with
`DRYRUN` set to preview the operation:

```bash
DRYRUN=1 sbt "scripts/runMain com.gu.mediaservice.scripts.ImageIdsCleanUp <csv-path>"
```

The script reads image IDs from the CSV's first column and writes outcomes to
`kill-notice-report.csv`. Unset `DRYRUN` to perform the cleanup.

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
