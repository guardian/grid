package com.gu.mediaservice.lib


import com.gu.hmac.HMACHeaders
import com.gu.mediaservice.lib.config.CommonConfig
import com.gu.mediaservice.lib.logging.GridLogging
import com.gu.pandahmac.HMACHeaderNames
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider
import play.api.libs.json.Json

import java.net.URI
import java.time.{ZoneOffset, ZonedDateTime}
import java.time.format.DateTimeFormatter
import software.amazon.awssdk.services.secretsmanager.SecretsManagerClient
import software.amazon.awssdk.services.secretsmanager.model.GetSecretValueRequest

import java.net.http.{HttpClient, HttpRequest, HttpResponse}
import scala.util.Try

private case class TelemetryEvent(
                                   app: String,
                                   stage: String,
                                   `type`: String,
                                   value: Int,
                                   eventTime: String,
                                   tags: Map[String, String]
                                 )


object SecretsManager {
  val secretsManagerClient = SecretsManagerClient
    .builder()
    .credentialsProvider(
      DefaultCredentialsProvider.builder().build()
    )
    .build()

  def getSecret(secretId: String) = {
    val secretValueRequest =
      GetSecretValueRequest.builder().secretId(secretId).build()
    Try(secretsManagerClient.getSecretValue(secretValueRequest))
      .map(_.secretString())

  }
}

class HMACClient(val secret: String) extends HMACHeaders

class Telemetry(config: CommonConfig, hmacClient: HMACClient, httpClient: HttpClient)
  extends GridLogging {
  private val telemetryUrl =
    if (config.stage == "Prod")
      "https://user-telemetry.gutools.co.uk/event"
    else
      "https://user-telemetry.code.dev-gutools.co.uk/event"

  def sendTelemetryEvent(
                          eventType: String,
                          tags: Map[String, String],
                          app: String = "grid"
                        ): Unit = {

    val telemetryURI = new URI(telemetryUrl)
    val hmacHeaderValues = hmacClient.createHMACHeaderValues(telemetryURI)

    val parameters = List(
      TelemetryEvent(
        app = app,
        stage = config.stage,
        `type` = eventType,
        value = 1,
        eventTime = ZonedDateTime
          .now(ZoneOffset.UTC)
          .format(DateTimeFormatter.ISO_INSTANT),
        tags = tags
      )
    )
    val body = Json.stringify(Json.toJson(parameters))

    val request = HttpRequest
      .newBuilder()
      .uri(URI.create(telemetryUrl))
      .header(HMACHeaderNames.dateKey, hmacHeaderValues.date)
      .header(HMACHeaderNames.hmacKey, hmacHeaderValues.token)
      .header("Content-Type", "application/json")
      .POST(HttpRequest.BodyPublishers.ofString(body))
      .build();

    val response =
      httpClient.send(request, HttpResponse.BodyHandlers.ofString())

    if (response.statusCode() >= 400) {
      logger.error(
        s"Failed to send telemetry event, got response ${response.statusCode} - ${response.body}"
      )
    } else {
      logger.info(
        s"Sent telemetry event, got response ${response.statusCode} - ${response.body}"
      )
    }
  }

}
