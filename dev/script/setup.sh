#!/usr/bin/env bash

set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
ROOT_DIR=${DIR}/../..

# load values from .env into environment variables
# see https://stackoverflow.com/a/30969768/3868241
set -o allexport
# shellcheck source=../.env
source "$ROOT_DIR/dev/.env"
set +o allexport

# ---- START static variables that shouldn't be changed
export AWS_PAGER=""
export AWS_CBOR_DISABLE=true

LOCALSTACK_ENDPOINT=http://localhost:4566

AUTH_STACK_FILE="$ROOT_DIR/dev/cloudformation/grid-dev-auth.yml"
AUTH_STACK_FILENAME=$(basename "$AUTH_STACK_FILE")
# ---- END

LOCAL_AUTH=false
NO_AUTH=false
CHEKOV=false
for arg in "$@"; do
  if [ "$arg" == "--clean" ]; then
    CLEAN=true
    shift
  fi
  if [ "$arg" == "--with-local-auth" ]; then
    LOCAL_AUTH=true
    shift
  fi
  if [ "$arg" == "--no-auth" ]; then
    LOCAL_AUTH=true
    NO_AUTH=true
    shift
  fi
  if [ "$arg" == "--chekov" ]; then
    CHEKOV=true
    shift
  fi
done

clean() {
  if [[ $CLEAN != true ]]; then
    return
  fi

  echo "removing all previous local infrastructure"

  rm -rf "$ROOT_DIR/dev/.localstack"
  echo "  removed historical localstack data"

  if [[ $CHEKOV == true ]]; then
    docker compose --profile containers down -v
  else
    docker compose down -v
  fi
  echo "  removed docker containers"

  docker compose build
  echo "  rebuilt docker containers"
}

startDocker() {
  # localstack is seeded (core stack, config files, api key) by its ready hook in dev/localstack/ready.d
  # and docker compose waits for that to complete, so this also reseeds after localstack is recreated
  docker compose up -d --wait
}

setupChekov() {
  caRoot=${CAROOT:-$(mkcert -CAROOT)}
  if [[ ! -f "$caRoot/rootCA.pem" || ! -f "$caRoot/rootCA-key.pem" ]]; then
    echo "Missing mkcert CA in $caRoot; run mkcert -install first"
    exit 1
  fi

  CAROOT="$caRoot" docker compose --profile containers up -d --wait chekov
  for alias in localstack.media grid-dev-imagebucket.s3 grid-dev-imageoriginbucket.s3; do
    docker compose exec -T chekov curl --fail-with-body --silent --show-error \
      --data-urlencode "sourceHostname=4566.grid-localstack.$DOMAIN" \
      --data-urlencode "alias=$alias.$DOMAIN" \
      http://127.0.0.1:18080/api/aliases
  done
}

setupDevNginx() {
  imageOriginBucket=$(getStackResource "$CORE_STACK_NAME" ImageOriginBucket)
  imagesBucket=$(getStackResource "$CORE_STACK_NAME" ImageBucket)

  target="$ROOT_DIR/dev/nginx-mappings.yml"

  sed -e "s/@IMAGE-ORIGIN-BUCKET/$imageOriginBucket/g" \
    -e "s/@IMAGE-BUCKET/$imagesBucket/g" \
    -e "s/@DOMAIN_ROOT/$DOMAIN/g" \
    "$ROOT_DIR/dev/nginx-mappings.yml.template" > "$target"

  dev-nginx setup-app "$target"
}

setupPanDomainConfiguration() {
  if [[ $LOCAL_AUTH != true ]]; then
    return
  fi

  echo "setting up pan domain authentication configuration for local auth"

  panDomainBucket=$(getStackResource "$AUTH_STACK_NAME" PanDomainBucket)

  PANDA_COOKIE_NAME=gutoolsAuth-assym

  OUTPUT_DIR=/tmp

  PANDA_PRIVATE_SETTINGS_FILE="$OUTPUT_DIR/$DOMAIN.settings"
  PANDA_PUBLIC_SETTINGS_FILE="$OUTPUT_DIR/$DOMAIN.settings.public"

  PRIVATE_KEY_FILE=$(mktemp "$OUTPUT_DIR/private-key.XXXXXX")
  PUBLIC_KEY_FILE=$(mktemp "$OUTPUT_DIR/public-key.XXXXXX")

  openssl genrsa -out "$PRIVATE_KEY_FILE" 4096
  openssl rsa -pubout -in "$PRIVATE_KEY_FILE" -out "$PUBLIC_KEY_FILE"

  privateKey=$(sed -e '1d' -e '$d' < "$PRIVATE_KEY_FILE" | tr -d '\n')
  publicKey=$(sed -e '1d' -e '$d'  < "$PUBLIC_KEY_FILE" | tr -d '\n')

  privateSettings=$(cat <<END
privateKey=${privateKey}
publicKey=${publicKey}
cookieName=${PANDA_COOKIE_NAME}
clientId=${OIDC_CLIENT_ID}
clientSecret=${OIDC_CLIENT_SECRET}
discoveryDocumentUrl=http://localhost:9014/.well-known/openid-configuration
END
)

  publicSettings=$(cat <<END
publicKey=${publicKey}
END
)

  echo "$privateSettings" > "$PANDA_PRIVATE_SETTINGS_FILE"
  echo "$publicSettings" > "$PANDA_PUBLIC_SETTINGS_FILE"

  filesToUpload=(
    "$PANDA_PRIVATE_SETTINGS_FILE"
    "$PANDA_PUBLIC_SETTINGS_FILE"
  )

  for file in "${filesToUpload[@]}"; do
    aws s3 cp "$file" "s3://$panDomainBucket/" --endpoint-url $LOCALSTACK_ENDPOINT
    echo "  uploaded $file to bucket $panDomainBucket"
  done

  rm -f "$PUBLIC_KEY_FILE"
  rm -f "$PRIVATE_KEY_FILE"
  rm -f "$PANDA_PRIVATE_SETTINGS_FILE"
  rm -f "$PANDA_PUBLIC_SETTINGS_FILE"
}

setupGuardianPermissionConfiguration() {
  if [[ $LOCAL_AUTH != true ]]; then
    return
  fi

  echo "setting up permissions configuration for Guardian local auth"

  permissionsBucket=$(getStackResource "$AUTH_STACK_NAME" PermissionsBucket)

  target="$ROOT_DIR/dev/config/permissions.json"

  sed -e "s/@EMAIL_DOMAIN/$EMAIL_DOMAIN/g" \
    "$target.template" > "$target"

  aws s3 cp "$target" \
    "s3://$permissionsBucket/" \
    --endpoint-url $LOCALSTACK_ENDPOINT

  echo "  uploaded file to $permissionsBucket"
}


getStackResource() {
  stackName=$1
  resourceName=$2

  stackResources=$(
    aws cloudformation describe-stack-resources \
      --stack-name "$stackName" \
      --endpoint-url $LOCALSTACK_ENDPOINT
  )

  resource=$(
    echo "$stackResources" \
    | jq -r ".StackResources[] | select(.LogicalResourceId == \"$resourceName\") | .PhysicalResourceId"
  )

  echo "$resource"
}

createGuardianLocalAuthStack() {
  if [[ $LOCAL_AUTH != true ]]; then
    return
  fi

  echo "creating local auth cloudformation stack"

  aws cloudformation create-stack \
    --stack-name "$AUTH_STACK_NAME" \
    --template-body "file://$AUTH_STACK_FILE" \
    --endpoint-url $LOCALSTACK_ENDPOINT > /dev/null
  echo "  created stack $AUTH_STACK_NAME using $AUTH_STACK_FILENAME"
}

generateConfig() {
  CONF_HOME="${HOME}/.grid"
  mkdir -p ${CONF_HOME}
  echo "generating configuration files"
  pushd "$ROOT_DIR/dev/script/generate-config"
  npm install
  NO_AUTH=$NO_AUTH npm run generate-config
  popd
  echo "  configuration files created in ${CONF_HOME}"
}

checkForJavaHome() {
  echo "Checking JAVA_HOME"
  if [[ -z "$JAVA_HOME" ]]; then
    echo "  JAVA_HOME not set, please set it before continuing"
    echo "  This can be done by adding \"export JAVA_HOME=\$(/usr/libexec/java_home)\" to ~/.profile"
    exit 1
  else
    echo "  JAVA_HOME is set to $JAVA_HOME"
  fi
}

main() {
  if [[ $CHEKOV == true && ${LOCALSTACK_BIND_ADDRESS:-127.0.0.1} != 0.0.0.0 ]]; then
    echo "Set LOCALSTACK_BIND_ADDRESS=0.0.0.0 for host Chekov to reach the devcontainer"
    exit 1
  fi
  checkForJavaHome
  clean
  startDocker

  if [[ $LOCAL_AUTH == true ]]; then
    if [[ $NO_AUTH != true ]]; then
      createGuardianLocalAuthStack
      setupPanDomainConfiguration
      setupGuardianPermissionConfiguration
    fi
  fi

  if [[ $CHEKOV == true ]]; then
    setupChekov
  else
    setupDevNginx
  fi
  generateConfig
  echo "Setup complete. You're now able to start Grid!"
}

main
