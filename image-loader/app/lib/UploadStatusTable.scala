package lib

import org.scanamo._
import org.scanamo.syntax._
import org.scanamo.generic.semiauto
import model.StatusType.{Completed, Failed, Pending, Prepared, Queued}
import model.{StatusType, UploadStatus, UploadStatusRecord}
import software.amazon.awssdk.services.dynamodb.{DynamoDbAsyncClient, DynamoDbAsyncClientBuilder}

import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

object UploadStatusTable {
  // Matches the legacy Scanamo generic.auto encoding: {"Prepared": "Prepared"}
  implicit val statusTypeFormat: DynamoFormat[StatusType] = {
    def toKey(status: StatusType): String = status match {
      case Prepared  => "Prepared"
      case Queued    => "Queued"
      case Pending   => "Pending"
      case Completed => "Completed"
      case Failed    => "Failed"
    }

    DynamoFormat.xmap[StatusType, Map[String, String]](
      _.toList match {
        case List(("Prepared", "Prepared"))   => Right(Prepared)
        case List(("Queued", "Queued"))       => Right(Queued)
        case List(("Pending", "Pending"))     => Right(Pending)
        case List(("Completed", "Completed")) => Right(Completed)
        case List(("Failed", "Failed"))       => Right(Failed)
        case other => Left(TypeCoercionError(new IllegalArgumentException(s"Invalid StatusType: $other")))
      },
      status => {
        val key = toKey(status)
        Map(key -> key)
      }
    )
  }

  implicit val uploadStatusRecordFormat: DynamoFormat[UploadStatusRecord] =
    semiauto.deriveDynamoFormat[UploadStatusRecord]

  private[lib] val isPrepared = "status" === (Prepared: StatusType)
}

class UploadStatusTable(config: ImageLoaderConfig) {
  import UploadStatusTable._

  val client = config.withAWSCredentials(DynamoDbAsyncClient.builder()).build()
  val scanamo = ScanamoAsync(client)
  private val uploadStatusTable = Table[UploadStatusRecord](config.uploadStatusTable)

  def getStatus(imageId: String) = {
    scanamo.exec(uploadStatusTable.get("id" === imageId))
  }

  def setStatus(uploadStatus: UploadStatusRecord) = {
    scanamo.exec(uploadStatusTable.put(uploadStatus))
  }

  def updateStatus(imageId: String, updateRequest: UploadStatus) = {
    val updateExpression = updateRequest.errorMessage match {
      case Some(error) => set("status", updateRequest.status) and set("errorMessage", error)
      case None => set("status", updateRequest.status)
    }
    val uploadStatusTableWithCondition =
      if(updateRequest.status == Queued) // can only transition to Queued status from Prepared status
        uploadStatusTable.when(attributeExists("id") and UploadStatusTable.isPrepared)
      else
        uploadStatusTable.when(attributeExists("id"))

    scanamo.exec(
      uploadStatusTableWithCondition
        .update(
          key = "id" === imageId,
          update = updateExpression
        )
    )
  }

  def queryByUser(user: String): Future[List[UploadStatusRecord]] = {
    scanamo.exec(uploadStatusTable.scan()).map {
      case Nil => List.empty[UploadStatusRecord]
      case recordsAndErrors => {
        recordsAndErrors
          .filter(item => item.isRight)
          .map(item => item.getOrElse(null))
          .filter(item => item.uploadedBy == user)
      }
    }
  }
}
