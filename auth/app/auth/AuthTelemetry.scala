package auth

import com.gu.mediaservice.lib.auth.provider.{ApiKeyAuthenticationProvider, MachineAuthenticationProvider}
import com.gu.mediaservice.lib.telemetry.DailyTelemetryScheduler
import org.apache.pekko.actor.Scheduler
import play.api.inject.ApplicationLifecycle

import scala.concurrent.Future

object AuthTelemetry {
  def start(provider: MachineAuthenticationProvider, scheduler: Scheduler, lifecycle: ApplicationLifecycle)
           (createScheduler: => DailyTelemetryScheduler): Unit = {
    provider match {
      case _: ApiKeyAuthenticationProvider =>
        val daily = createScheduler
        lifecycle.addStopHook(() => {
          daily.stop()
          Future.successful(())
        })
        daily.start(scheduler)
      case _ => ()
    }
  }
}
