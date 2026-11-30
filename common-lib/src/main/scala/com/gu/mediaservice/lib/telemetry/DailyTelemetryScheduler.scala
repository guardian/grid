package com.gu.mediaservice.lib.telemetry

import com.gu.mediaservice.lib.logging.GridLogging
import org.apache.pekko.actor.{Cancellable, Scheduler}

import scala.concurrent.duration._
import scala.concurrent.{ExecutionContext, Future}
import scala.util.control.NonFatal

class DailyTelemetryScheduler(bucket: String,
                              telemetry: Telemetry,
                             )(implicit ec: ExecutionContext) extends GridLogging {

  private var cancellable: Option[Cancellable] = None


  def start(scheduler: Scheduler): Unit = {
    cancellable = Some(scheduler.scheduleAtFixedRate(Duration.Zero, 1.day)(() => {{
      // Dispatch the (synchronous, blocking) HTTP send off the scheduler thread.
      Future {
        println(s"Daily telemetry event for bucket $bucket")
      }.recover {
        case NonFatal(e) => logger.error(s"Daily telemetry failed", e)
      }
    }}))
  }



  def stop(): Unit = cancellable.foreach(_.cancel())
}
