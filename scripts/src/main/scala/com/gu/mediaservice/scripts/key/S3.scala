package com.gu.mediaservice.scripts.key

import com.gu.mediaservice.lib.auth.{ApiAccessor, ApiKeyConfig, Day, Expiry, Month, Week}
import play.api.libs.json.Json
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider
import software.amazon.awssdk.core.sync.RequestBody
import software.amazon.awssdk.regions.Region
import software.amazon.awssdk.services.s3.S3Client
import software.amazon.awssdk.services.s3.model.{GetObjectRequest, GetObjectTaggingRequest, ListObjectsV2Request, NoSuchKeyException, PutObjectRequest, Tag, Tagging}

import scala.jdk.CollectionConverters._
import java.nio.charset.StandardCharsets

class S3(bucket: String) {

  private val s3 = S3Client.builder
    .region(Region.EU_WEST_1)
    .credentialsProvider(DefaultCredentialsProvider.builder.profileName("media-service").build)
    .build

  private  def buildTag(name: String, value: String): Tag = {
    Tag.builder().key(name).value(value).build()
  }
  private def taggging(tags: List[Tag]): Tagging = {
    Tagging.builder().tagSet(tags: _*).build()
  }
  def upload(key: String, config: ApiKeyConfig, ttl: Option[Expiry]): Unit = {

    val tags = List(buildTag("schema", "v2")) ++ ttl.map(expiry => buildTag("ttl", expiry.days.toString)).toList

    val s3key = s"${config.name}-$key"
    val request = PutObjectRequest.builder()
      .bucket(bucket)
      .key(s3key)
      .tagging(taggging(tags))
      .build()

    val body = RequestBody.fromString(Json.stringify(Json.toJson(config)))
    s3.putObject(request, body)
    println(s"Created key: ${s3key} with tier ${config.tier} and expiry ${ttl.map(_.days).getOrElse("none")}")
  }

  def getKey(key: String)= {
    val bytes = s3.getObject(GetObjectRequest.builder().key(key).bucket(bucket).build()).readAllBytes();;
    new String(bytes, StandardCharsets.UTF_8)
  }

  def getObjectAsString(key: String): Option[String] = {
    try {
      val stream = s3.getObject(GetObjectRequest.builder().key(key).bucket(bucket).build());
      Some(new String(stream.readAllBytes(), StandardCharsets.UTF_8))
    } catch {
      case e: NoSuchKeyException =>
        None
    }
  }

  def delete(key: String): Unit = {
    s3.deleteObject(builder => builder.bucket(bucket).key(key))
  }

  def objectTags(key: String): Map[String, String] = {
    s3.getObjectTagging(
      GetObjectTaggingRequest.builder().bucket(bucket).key(key).build()
    ).tagSet().asScala.map(t => t.key() -> t.value()).toMap
  }

  def fetchAll(): Map[String, (ApiAccessor, Option[String])] = {
    val contents = s3.listObjectsV2(ListObjectsV2Request.builder().bucket(bucket).build())
      .contents().asScala.toList
      .filterNot(obj => obj.key().endsWith("/") && obj.size() == 0L)
    contents.map(_.key()).flatMap { key =>
      val schema = objectTags(key).get("schema")
      getObjectAsString(key).flatMap({ content =>
        try {
          Some(key -> (ApiAccessor(content), schema))
        } catch {
          case e: Exception =>
            println(s"Failed to parse ApiAccessor from key $key: ${e.getMessage}")
            None
        }
      })
    }.toMap
  }
}
