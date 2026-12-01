package auth

import com.gu.mediaservice.lib.management.{InnerServiceStatusCheckController, Management}
import com.gu.mediaservice.lib.play.GridComponents
import com.gu.mediaservice.lib.telemetry.{DailyTelemetryScheduler, HMACClient, SecretsManager, Telemetry}
import play.api.ApplicationLoader.Context
import play.api.{Configuration, Environment}
import play.api.http.HttpConfiguration
import router.Routes

import java.net.http.HttpClient

class AuthComponents(context: Context) extends GridComponents(context, new AuthConfig(_)) {
  final override lazy val httpConfiguration = AuthHttpConfig(configuration, context.environment)

  final override val buildInfo = utils.buildinfo.BuildInfo

  val controller = new AuthController(auth, providers, config, controllerComponents, authorisation)
  val permissionsAwareManagement = new Management(controllerComponents, buildInfo)
  val InnerServiceStatusCheckController = new InnerServiceStatusCheckController(auth, controllerComponents, config.services, wsClient)

  AuthTelemetry.start(providers.apiProvider, actorSystem.scheduler, applicationLifecycle) {
    val bucket = config.configuration.get[String]("authentication.providers.machine.config.authKeyStoreBucket")
    val secret = SecretsManager.getSecret(config.telemtryHmacSecretName)
      .getOrElse(throw new IllegalStateException(s"Telemetry HMAC secret not found, ${config.telemtryHmacSecretName}"))
    val telemetry = new Telemetry(config, new HMACClient(secret), HttpClient.newHttpClient())
    new DailyTelemetryScheduler(bucket, config, telemetry)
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
