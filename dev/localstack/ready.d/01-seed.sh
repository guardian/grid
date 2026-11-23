#!/bin/bash

set -euo pipefail

export AWS_DEFAULT_REGION=eu-west-1

STACK=grid-dev-core
SEED=/seed

API_KEY=$(grep '^API_KEY=' "$SEED/.env" | cut -d= -f2-)

awslocal cloudformation create-stack --stack-name "$STACK" --template-body "file://$SEED/cloudformation/grid-dev-core.yml"
awslocal cloudformation wait stack-create-complete --stack-name "$STACK"

awslocal s3 cp "$SEED/config/photographers.json" s3://grid-dev-configbucket/
awslocal s3 cp "$SEED/config/rcs-quota.json" s3://grid-dev-configbucket/
awslocal s3 cp "$SEED/config/usage_rights.json" s3://grid-dev-configbucket/
awslocal s3 cp "$SEED/config/usages.eml" s3://grid-dev-usagemailbucket/
echo "DEV Key" | awslocal s3 cp - "s3://grid-dev-keybucket/$API_KEY"
