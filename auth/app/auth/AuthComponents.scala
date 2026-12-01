package auth

import com.gu.mediaservice.lib.logging.GridLogging
import com.gu.mediaservice.lib.management.{InnerServiceStatusCheckController, Management}
import com.gu.mediaservice.lib.play.GridComponents
import com.gu.mediaservice.lib.telemetry.{DailyTelemetryScheduler, HMACClient, SecretsManager, Telemetry}
import play.api.ApplicationLoader.Context
import play.api.{Configuration, Environment}
import play.api.http.HttpConfiguration
import router.Routes

import java.net.http.HttpClient

class AuthComponents(context: Context) extends GridComponents(context, new AuthConfig(_)) with GridLogging {
  final override lazy val httpConfiguration = AuthHttpConfig(configuration, context.environment)

  final override val buildInfo = utils.buildinfo.BuildInfo

  val controller = new AuthController(auth, providers, config, controllerComponents, authorisation)
  val permissionsAwareManagement = new Management(controllerComponents, buildInfo)
  val InnerServiceStatusCheckController = new InnerServiceStatusCheckController(auth, controllerComponents, config.services, wsClient)

  if(config.telemetryEnabled) {
    SecretsManager.getSecret(config.telemtryHmacSecretName) match {
      case None => logger.error(s"Telemetry is enabled but secret ${config.telemtryHmacSecretName} could not be retrieved from AWS Secrets Manager")
      case Some(secret) =>
        val identitySecret = config.telemetryIdentitySecretName
          .flatMap(SecretsManager.getSecret).filter(_.nonEmpty)
        identitySecret match {
          case Some(value) if value != secret =>
            logger.info("Telemetry is enabled")
            AuthTelemetry.start(providers.apiProvider, actorSystem.scheduler, applicationLifecycle) {
              val bucket = config.configuration.get[String]("authentication.providers.machine.config.authKeyStoreBucket")
              val telemetry = new Telemetry(config, new HMACClient(secret), HttpClient.newHttpClient())
              new DailyTelemetryScheduler(bucket, config, telemetry, value)
            }
          case Some(_) =>
            logger.error("Telemetry is disabled: identity and authentication secrets must be different")
          case None =>
            logger.error("Telemetry is disabled: telemetry.identity.secret.name must reference an available, non-empty secret")
        }
    }
  } else {
    logger.info("Telemetry is disabled")
  }

  override val router = new Routes(httpErrorHandler, controller, permissionsAwareManagement, InnerServiceStatusCheckController)
}

object AuthHttpConfig {
  def apply(playConfig: Configuration, environment: Environment): HttpConfiguration = {
    val base = HttpConfiguration.fromConfiguration(playConfig, environment)
    base.copy(session =
      base.session.copy(sameSite = None)
    )
  }
}
