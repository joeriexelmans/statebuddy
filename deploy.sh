sh build.sh

echo "Deploying in 3 seconds ..."
sleep 3

bucket_name="statebuddy"

# copy assets (browsers should cache these pretty much indefinitely)
aws s3 sync \
  --storage-class ONEZONE_IA \
  --cache-control "public, max-age=31536000, immutable" \
  --exclude '*.js.map' \
  --no-overwrite \
  dist/assets s3://$bucket_name/assets

# commits *should* be immutable, but only if our git tree is clean (no uncommitted changes) ...
# since this involves not a lot of data, let's always overwrite it.
aws s3 sync \
  --storage-class ONEZONE_IA \
  --cache-control "public, max-age=31536000, immutable" \
  dist/permalink s3://$bucket_name/permalink

# tags are mutable
aws s3 cp \
  --recursive \
  --storage-class ONEZONE_IA \
  --cache-control "public, no-cache" \
  dist/tags s3://$bucket_name/tags

# landing page is also mutable
aws s3 cp \
  --storage-class ONEZONE_IA \
  --cache-control "public, no-cache" \
  dist/index.html s3://$bucket_name/index.html

# error page (served by S3 when address not found)
aws s3 cp \
  --storage-class ONEZONE_IA \
  --cache-control "public, no-cache" \
  dist/404.html s3://$bucket_name/404.html

# a curated list of StateBuddy versions
aws s3 cp \
  --storage-class ONEZONE_IA \
  --cache-control "public, no-cache" \
  dist/versions.json s3://$bucket_name/versions.json

# set CORS policy to allow all origins (everything is public so ...)
# outcommented because only needs to be done once
  # aws s3api put-bucket-cors \
  #   --bucket $bucket_name \
  #   --cors-configuration file://cors.json

# verify
  # aws s3api get-bucket-cors --bucket $bucket_name
