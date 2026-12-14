package store

import lib.CollectionsConfig
import org.mockito.ArgumentMatchers.any
import org.mockito.Mockito.{mock, times, verify, when}
import org.scalatest.funspec.AnyFunSpec
import software.amazon.awssdk.services.dynamodb.DynamoDbAsyncClient
import software.amazon.awssdk.services.dynamodb.model.{DeleteItemRequest, DeleteItemResponse, ScanRequest, ScanResponse}

import java.util.concurrent.CompletableFuture
import scala.concurrent.Await
import scala.concurrent.duration._

class CollectionsStoreTest extends AnyFunSpec {
  it("caches getAll until a collection is changed") {
    val dynamoClient = mock(classOf[DynamoDbAsyncClient])
    when(dynamoClient.scan(any[ScanRequest])).thenAnswer(_ => CompletableFuture.completedFuture(ScanResponse.builder().build()))
    when(dynamoClient.deleteItem(any[DeleteItemRequest])).thenAnswer(_ => CompletableFuture.completedFuture(DeleteItemResponse.builder().build()))
    val store = new CollectionsStore(mock(classOf[CollectionsConfig])) {
      override lazy val client: DynamoDbAsyncClient = dynamoClient
    }

    Await.result(store.getAll, 5.seconds)
    Await.result(store.getAll, 5.seconds)
    verify(dynamoClient, times(1)).scan(any[ScanRequest])

    Await.result(store.remove(List("news")), 5.seconds)
    Await.result(store.getAll, 5.seconds)
    verify(dynamoClient, times(2)).scan(any[ScanRequest])
  }
}
