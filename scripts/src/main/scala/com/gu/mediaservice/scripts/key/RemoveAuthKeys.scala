package com.gu.mediaservice.scripts.key
import com.gu.mediaservice.lib.auth.ApiAccessor

import java.util.Date


case class DeletionDecision(shouldRemove: Boolean, reason: String, name: String, key: String)

object RemoveAuthKeys extends App {
  private val protectedNames = Set("facia-tool", "In Design (Testing)", "Print Usage", "RCS")

  val delete = args.contains("--delete")

  val bucket = sys.env.getOrElse("API_KEY_BUCKET", throw new IllegalArgumentException("API_KEY_BUCKET environment variable is not set"))

  val s3 = new S3(bucket)

  val keysInTheBucket = s3.fetchAll()

  println(s"Found ${keysInTheBucket.size} keys in the bucket")
  println(s"Running in delete mode: ${delete} on bucket ${bucket}")


  val deleteDecision = keysInTheBucket.map({ case (key, (apiAccessor, schema)) => shouldDelete(key, apiAccessor, schema) })

  val (toDelete, toKeep) = deleteDecision.partition(_.shouldRemove)

  println(s"Found ${toDelete.size} keys to delete and ${toKeep.size} keys to keep")

  val confirmed = !delete || {
    println(s"Type 'yes' to continue deleting ${toDelete.size} keys from bucket '$bucket'; anything else cancels:")
    scala.io.StdIn.readLine() == "yes"
  }

  if (!confirmed) {
    println("Deletion cancelled; no keys were deleted.")
  } else {
    val deletedNames = toDelete.map(
      d => {
        if (delete) {
          println(s"Deleting key ${d.name} with key ${d.key} because ${d.reason}")
          s3.delete(d.key)
        }
        else {
          println(s"Would delete key ${d.name} with key ${d.key} because ${d.reason}")
        }
        d.name
      }
    ).toList
    toKeep.foreach(d => println(s"Kept key ${d.name} with key ${d.key} because ${d.reason}"))

    writeResultsCsv(deletedNames)
  }

  def writeResultsCsv(deletedNames: List[String]): Unit = {
    val csvContent = deletedNames.mkString("\n")
    val filePath = s"deleted_keys_${new Date().getTime}.csv"
    import java.nio.file.{Files, Paths}
    Files.write(Paths.get(filePath), csvContent.getBytes)
    println(s"Deleted keys written to $filePath")
  }

  def shouldDelete(key: String, accessor: ApiAccessor, schema: Option[String]): DeletionDecision = {
    if (protectedNames.contains(accessor.identity)) {
      DeletionDecision(shouldRemove = false, "Protected name", accessor.identity, key)
    } else if (schema.isEmpty && accessor.version == 1) {
      DeletionDecision(shouldRemove = true, "V1 Key", accessor.identity, key)
    } else {
      DeletionDecision(shouldRemove = false, "Schema version v2", accessor.identity, key)
    }
  }
}
