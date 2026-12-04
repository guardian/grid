package com.gu.mediaservice.scripts.key

import com.gu.mediaservice.lib.auth._


object CreateKeyV2 extends App {

  if (args.contains("--help")) {
    println(KeyArgs.usage)
    sys.exit(0)
  }

  val parsed = KeyArgs.parse(args).fold(
    error => {
      System.err.println(s"Error: $error\n\n${KeyArgs.usage}")
      sys.exit(1)
    },
    identity
  )

  val s3Bucket = sys.env.getOrElse("API_KEY_BUCKET", throw new RuntimeException("API_KEY_BUCKET environment variable not set"))

  val s3Client = new S3(s3Bucket)

  val apiKeyConfig = ApiKeyConfig(parsed.name, parsed.tier, parsed.principalType, parsed.expiry)

  val key = KeyGenerator.randomKey()

  s3Client.upload(key, apiKeyConfig, ApiKeyConfig.resolveExpiry(parsed.expiry, parsed.principalType))

}
