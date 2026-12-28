#!/usr/bin/env bash
# Sets up, in an AWS account, what lets a project's client answer by e-mail
# (docs/deployment.md, « Answers by e-mail »): Amazon SES receives the mail of
# one subdomain, keeps each message in a private bucket and announces it to
# Terranova over SNS.
#
# Made for AWS CloudShell, where the AWS CLI is already signed in. Safe to run
# again: whatever exists is kept. It touches nothing it did not create, except
# that its rule joins the account's active receipt rule set when there is one
# (AWS allows a single active set per region).
#
#   bash inbound_mail.sh              everything, then waits for Terranova
#   bash inbound_mail.sh --new-key    also replaces a lost secret key
set -euo pipefail
export AWS_PAGER=""

SENDING_DOMAIN="${SENDING_DOMAIN:-terranova.semisto.org}"
DOMAIN="${DOMAIN:-reply.$SENDING_DOMAIN}"
WEBHOOK="${WEBHOOK:-https://$SENDING_DOMAIN/webhooks/inbound_emails}"
REGION="${INBOUND_REGION:-eu-west-1}"
WAIT_MINUTES="${WAIT_MINUTES:-45}"
NAME="terranova-inbound-mail"

say() { printf '\n%s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
BUCKET="$NAME-$ACCOUNT"

# The account that sends Terranova's mail has its domain verified: a subdomain
# is covered by it, and any other account is the wrong one.
STATUS=$(aws ses get-identity-verification-attributes --region "$REGION" --identities "$SENDING_DOMAIN" \
  --query "VerificationAttributes.\"$SENDING_DOMAIN\".VerificationStatus" --output text)
[ "$STATUS" = "Success" ] || stop "$SENDING_DOMAIN is not verified in SES, account $ACCOUNT, region $REGION. Nothing was created. Is this the AWS account that sends Terranova's e-mails?"

say "Account $ACCOUNT, region $REGION: receiving for $DOMAIN"

# 1. The topic.
TOPIC=$(aws sns create-topic --region "$REGION" --name "$NAME" --query TopicArn --output text)
echo "topic   ok"

# 2. The active receipt rule set, ours if there is none.
RULE_SET=$(aws ses describe-active-receipt-rule-set --region "$REGION" --query Metadata.Name --output text)
if [ -z "$RULE_SET" ] || [ "$RULE_SET" = "None" ]; then
  RULE_SET="$NAME"
  aws ses describe-receipt-rule-set --region "$REGION" --rule-set-name "$RULE_SET" >/dev/null 2>&1 ||
    aws ses create-receipt-rule-set --region "$REGION" --rule-set-name "$RULE_SET"
  aws ses set-active-receipt-rule-set --region "$REGION" --rule-set-name "$RULE_SET"
fi
echo "rules   ok ($RULE_SET)"

# 3. The private bucket: only this rule may write in it, and a message
# Terranova could not read leaves after 7 days.
if ! aws s3api head-bucket --bucket "$BUCKET" >/dev/null 2>&1; then
  aws s3api create-bucket --region "$REGION" --bucket "$BUCKET" --create-bucket-configuration "LocationConstraint=$REGION" >/dev/null
fi
aws s3api put-public-access-block --region "$REGION" --bucket "$BUCKET" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-policy --region "$REGION" --bucket "$BUCKET" --policy "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [{
    \"Sid\": \"AllowSESPuts\", \"Effect\": \"Allow\", \"Principal\": {\"Service\": \"ses.amazonaws.com\"},
    \"Action\": \"s3:PutObject\", \"Resource\": \"arn:aws:s3:::$BUCKET/*\",
    \"Condition\": {\"StringEquals\": {
      \"AWS:SourceAccount\": \"$ACCOUNT\",
      \"AWS:SourceArn\": \"arn:aws:ses:$REGION:$ACCOUNT:receipt-rule-set/$RULE_SET:receipt-rule/$NAME\"
    }}
  }]
}"
aws s3api put-bucket-lifecycle-configuration --region "$REGION" --bucket "$BUCKET" --lifecycle-configuration \
  '{"Rules": [{"ID": "forget-after-7-days", "Status": "Enabled", "Filter": {"Prefix": ""}, "Expiration": {"Days": 7}}]}' >/dev/null
echo "bucket  ok"

# 4. The rule. A new bucket policy takes a few seconds to count.
if ! aws ses describe-receipt-rule --region "$REGION" --rule-set-name "$RULE_SET" --rule-name "$NAME" >/dev/null 2>&1; then
  RULE="{
    \"Name\": \"$NAME\", \"Enabled\": true, \"ScanEnabled\": true, \"TlsPolicy\": \"Optional\", \"Recipients\": [\"$DOMAIN\"],
    \"Actions\": [{\"S3Action\": {\"BucketName\": \"$BUCKET\", \"TopicArn\": \"$TOPIC\"}}]
  }"
  for attempt in 1 2 3 4 5 6; do
    if ERROR=$(aws ses create-receipt-rule --region "$REGION" --rule-set-name "$RULE_SET" --rule "$RULE" 2>&1); then break; fi
    [ "$attempt" = 6 ] && stop "$ERROR"
    sleep 5
  done
fi
echo "rule    ok"

# 5. The key Terranova reads with: this bucket, and nothing else.
aws iam get-user --user-name "$NAME" >/dev/null 2>&1 || aws iam create-user --user-name "$NAME" >/dev/null
aws iam put-user-policy --user-name "$NAME" --policy-name "read-inbound-mail" --policy-document "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [
    {\"Effect\": \"Allow\", \"Action\": [\"s3:GetObject\", \"s3:DeleteObject\"], \"Resource\": \"arn:aws:s3:::$BUCKET/*\"},
    {\"Effect\": \"Allow\", \"Action\": \"s3:ListBucket\", \"Resource\": \"arn:aws:s3:::$BUCKET\"}
  ]
}"
OLD_KEYS=$(aws iam list-access-keys --user-name "$NAME" --query "AccessKeyMetadata[].AccessKeyId" --output text)
[ "$OLD_KEYS" = "None" ] && OLD_KEYS=""
if [ "${1:-}" = "--new-key" ]; then
  for KEY in $OLD_KEYS; do aws iam delete-access-key --user-name "$NAME" --access-key-id "$KEY"; done
  OLD_KEYS=""
fi
if [ -z "$OLD_KEYS" ]; then
  read -r KEY_ID SECRET < <(aws iam create-access-key --user-name "$NAME" --query "AccessKey.[AccessKeyId,SecretAccessKey]" --output text)
else
  KEY_ID="${OLD_KEYS%%[[:space:]]*}"
  SECRET="(shown the first time only; lost? run again with --new-key)"
fi
echo "key     ok"

cat <<VALUES

------------ variables for Terranova (the last one is a secret) ------------
INBOUND_MAIL_DOMAIN=$DOMAIN
INBOUND_MAIL_REGION=$REGION
INBOUND_MAIL_BUCKET=$BUCKET
INBOUND_MAIL_SNS_TOPIC_ARN=$TOPIC
INBOUND_MAIL_ACCESS_KEY_ID=$KEY_ID
INBOUND_MAIL_SECRET_ACCESS_KEY=$SECRET
----------------------------------------------------------------------------
DNS: $DOMAIN  MX  10 inbound-smtp.$REGION.amazonaws.com
VALUES

# 6. Terranova hears about each message, once it knows the variables: until
# then its webhook answers 503 and could not confirm the subscription.
subscription() {
  aws sns list-subscriptions-by-topic --region "$REGION" --topic-arn "$TOPIC" \
    --query "Subscriptions[?Endpoint=='$WEBHOOK'].SubscriptionArn | [0]" --output text
}
case "$(subscription)" in arn:*) say "DONE: Terranova already listens."; exit 0 ;; esac

say "Set the variables in Terranova and redeploy. This window waits (up to $WAIT_MINUTES minutes) and finishes by itself."
DEADLINE=$((SECONDS + WAIT_MINUTES * 60))
until CODE=$(curl -s -o /dev/null -w '%{http_code}' -m 15 -X POST -H 'Content-Type: text/plain' -d '{}' "$WEBHOOK" || true); [ "$CODE" = 403 ]; do
  [ "$SECONDS" -ge "$DEADLINE" ] && stop "Terranova does not have the variables yet ($CODE). Run this again once it is redeployed."
  printf '.'
  sleep 10
done
aws sns subscribe --region "$REGION" --topic-arn "$TOPIC" --protocol https --notification-endpoint "$WEBHOOK" >/dev/null
for _ in $(seq 1 12); do
  case "$(subscription)" in arn:*) say "DONE: Terranova confirmed, answers by e-mail are on."; exit 0 ;; esac
  sleep 5
done
stop "Terranova did not confirm the subscription. Run this again in a few minutes."
