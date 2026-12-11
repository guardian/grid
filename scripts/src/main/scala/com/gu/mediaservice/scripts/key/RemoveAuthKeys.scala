package com.gu.mediaservice.scripts.key
import com.gu.mediaservice.lib.auth.ApiAccessor

case class DeletionDecision(shouldRemove: Boolean, reason: String, name: String, key: String)
case class DeletedResult(success: Boolean, key: String)

case class KeyData(key: String, apiAccessor: ApiAccessor, schema: Option[String])

object RemoveAuthKeys extends App {
  private val protectedNames = Set("facia-tool", "In Design (Testing)", "Print Usage", "RCS")

  val deleteMode = args.contains("--delete")

  val bucket = sys.env.getOrElse("API_KEY_BUCKET", throw new IllegalArgumentException("API_KEY_BUCKET environment variable is not set"))

  val s3 = new S3(bucket)

  val keysInTheBucket = s3.fetchAll()

  println(s"Found ${keysInTheBucket.size} keys in the bucket")
  println(s"Running in delete mode: $deleteMode on bucket $bucket")

  val deleteDecisions = keysInTheBucket.map(shouldDelete)

  val (toDelete, toKeep) = deleteDecisions.partition(_.shouldRemove)

  println(s"Found ${toDelete.size} keys to delete and ${toKeep.size} keys to keep")

  println("\n====== KEYS TO DELETE ======\n")
  toDelete.foreach(d => {
    if(deleteMode) println(s"Key ${d.name} with key ${d.key} will be deleted because ${d.reason}")
    else println(s"DRY MODE: Key ${d.name} with key ${d.key} would be deleted because ${d.reason}")
  })

  println("\n====== KEYS TO KEEP ======\n")
  toKeep.foreach(d => {
    println(s"Key ${d.name} with key ${d.key} will be kept because ${d.reason}")
  })

  val confirmed = !deleteMode || {
    println(s"Type 'yes' to continue deleting ${toDelete.size} keys from bucket '$bucket'; anything else cancels:")
    scala.io.StdIn.readLine() == "yes"
  }

  if (!confirmed) {
    println("Deletion cancelled; no keys were deleted.")
  } else {
    if(deleteMode) {
      val deletedResults = toDelete.map(d => deleteFromS3(d.key))
      val (successes, failures) = deletedResults.partition(_.success)
      println(s"Deleted ${successes.size} keys successfully")
      if (failures.nonEmpty) {
        println(s"Failed to delete ${failures.size} keys: ${failures.map(_.key).mkString(", ")}")
      }
    } else {
      println(s"DRY MODE: Would have deleted ${toDelete.size} keys")
    }
  }

  def deleteFromS3(key: String): DeletedResult = {
    try {
      s3.delete(key)
      println(s"Deleted key $key from S3")
      DeletedResult(success = true, key)
    } catch {
      case e: Exception =>
        println(s"Failed to delete key $key from S3: ${e.getMessage}")
        DeletedResult(success = false, key)
    }
  }

  def shouldDelete(keyData: KeyData): DeletionDecision = {
    val KeyData(key, accessor, schema) = keyData

    if (protectedNames.contains(accessor.identity)) {
      DeletionDecision(shouldRemove = false, "Protected name", accessor.identity, key)
    } else if (schema.isEmpty && accessor.version == 1) {
      DeletionDecision(shouldRemove = true, "V1 Key", accessor.identity, key)
    } else if (schema.contains("v2") && accessor.version == 2) {
      DeletionDecision(shouldRemove = false, "Schema tag present and parsed as v2", accessor.identity, key)
    } else {
      DeletionDecision(shouldRemove = false, "Key in unclear state", accessor.identity, key)
    }
  }
}
