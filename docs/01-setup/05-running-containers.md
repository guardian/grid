# Running Grid as containers

Each Grid app (`auth`, `collections`, `cropper`, `image-loader`, `kahuna`, `leases`, `media-api`,
`metadata-editor`, `thrall`, `usage`) can be built as a container image.
On `main`, [`cd.yml`](../../.github/workflows/cd.yml) builds each image and publishes it to ECR
(`guardian/grid/<app>`) using `guardian/actions-ecr/push`.

## Build locally

> [!IMPORTANT]
> `kahuna` needs its client-side assets first: `cd kahuna && npm install-clean && npm run dist`.

Build all of the container images with the following command:

```shell script
sbt Docker/publishLocal
```
Notes on the image:
- Base image is `amazoncorretto:25-alpine`. Some services such as `image-loader`, `cropper` and `media-api` also include GraphicsMagick, ImageMagick, ExifTool, libvips and pngquant.
- Compose selects libvips for image operations because Alpine's GraphicsMagick package cannot encode the ICC profiles used during uploads.
- In ECS the task id (from the task metadata endpoint) is used as the instance id in logs.
- `docker compose` does not rebuild the image on redeploy, a manual `sbt Docker/publishLocal` needs to be ran after code changes.

## Test with docker compose

The `containers` profile in [`docker-compose.yml`](../../docker-compose.yml) runs the locally built images against the
usual compose services. It needs `./dev/script/setup.sh --no-auth --chekov` to have been run first (it populates
localstack and generates `~/.grid`, which is mounted read-only into each container). Compose runs Chekov on
the devcontainer's loopback ports 80 and 443 for local and Grid-container requests. It does **not** publish
those ports to the browser host; the host's existing Chekov provides browser-facing HTTPS.

```shell script
mkcert -install
export CAROOT="$(mkcert -CAROOT)"
export LOCALSTACK_BIND_ADDRESS=0.0.0.0
./dev/script/setup.sh --no-auth --chekov
docker compose --profile containers up -d --wait
docker compose exec -T chekov curl --fail-with-body --silent --show-error \
  --data-urlencode "sourceHostname=loader.media.local.dev-gutools.co.uk" \
  --data-urlencode "alias=loader-projection.media.local.dev-gutools.co.uk" \
  http://127.0.0.1:18080/api/aliases
docker compose --profile containers down
```

Rebuild the devcontainer after changing its port metadata. The host Chekov discovers the forwarded ports
from `.devcontainer/escapehatch.json` and aliases the LocalStack route for signed uploads and S3 image URLs.
The browser host must resolve `*.local.dev-gutools.co.uk` to itself and trust its own Chekov certificate.
The host Chekov must be able to reach the devcontainer's forwarded ports, including `4566`. Inside the
devcontainer, the same HTTPS hostnames resolve to the inner Chekov and use its mkcert CA. Chekov's Docker
socket and CA private-key mounts are limited to the inner proxy; run only trusted images against the local daemon.
`LOCALSTACK_BIND_ADDRESS` changes the gateway bind from loopback for this opt-in flow; leave it unset for
ordinary local development.
If the host Chekov does not apply the devcontainer's alias labels, add `localstack.media`, `grid-dev-imagebucket.s3`,
and `grid-dev-imageoriginbucket.s3` as aliases of its LocalStack route in the host Chekov UI. Likewise, alias
`loader-projection.media` to `loader.media` if it is not already present.
Apps are exposed on the same host ports as when run with sbt (e.g. media-api on `9001`); stop any sbt-run apps first.
Set `GRID_IMAGE_VERSION` to test a tag other than `DEV`.

### Localstack seeding

Localstack does not persist its state. Instead, the scripts in [`dev/localstack/ready.d`](../../dev/localstack/ready.d) run each time localstack starts: they create the `grid-dev-core` CloudFormation stack (which has fixed resource names) and upload the config files and API key. `up` and `down` therefore always reseed it, and `~/.grid` stays valid. App containers wait for localstack to be healthy, which happens once seeding completes.

If you have localstack data from before this change, re-run `./dev/script/setup.sh --no-auth --chekov --clean`. The `--with-local-auth` stack is still created by `setup.sh` and is not reseeded automatically.
