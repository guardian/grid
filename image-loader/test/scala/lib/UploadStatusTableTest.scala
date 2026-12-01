package lib

import model.{StatusType, UploadStatusRecord}
import org.scalatest.OptionValues
import org.scalatest.funspec.AnyFunSpec
import org.scalatest.matchers.should.Matchers
import org.scanamo.{DynamoObject, DynamoValue}
import org.scanamo.query.UniqueKey

class UploadStatusTableTest extends AnyFunSpec with Matchers with OptionValues {
  import UploadStatusTable._

  it("compares the queued transition against the status stored by prepare") {
    val record = UploadStatusRecord("image", None, "uploader", "2026-01-01T00:00:00Z", None, StatusType.Prepared, None, 0L)
    val storedStatus = uploadStatusRecordFormat.write(record).asObject.value("status").value

    UniqueKey(UploadStatusTable.isPrepared).toDynamoObject("status") shouldBe Some(storedStatus)
  }

  it("serializes and deserializes StatusType in the legacy DynamoDB map format") {
    val cases = List(
      StatusType.Prepared  -> "Prepared",
      StatusType.Queued    -> "Queued",
      StatusType.Pending   -> "Pending",
      StatusType.Completed -> "Completed",
      StatusType.Failed    -> "Failed"
    )

    cases.foreach { case (status, key) =>
      val expected = DynamoValue.fromDynamoObject(DynamoObject.singleton(key, DynamoValue.fromString(key)))
      statusTypeFormat.write(status) shouldBe expected
      statusTypeFormat.read(expected) shouldBe Right(status)
    }

    val invalid = DynamoValue.fromString("PREPARED")
    statusTypeFormat.read(invalid).isLeft shouldBe true
  }
}