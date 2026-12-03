package com.gu.mediaservice.scripts.key

import com.sun.net.httpserver.{HttpExchange, HttpHandler, HttpServer}
import org.scalatest.funspec.AnyFunSpec

import java.net.{InetSocketAddress, URI}
import scala.collection.mutable.ListBuffer

class UploadTierSmokeTestTest extends AnyFunSpec {
  private def withServer(internalUploadStatus: Int, adminUploadStatus: Int, readStatus: Int = 200)
                        (test: (URI, ListBuffer[(String, String, String, List[Byte])]) => Unit): Unit = {
    val requests = ListBuffer.empty[(String, String, String, List[Byte])]
    val server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0)
    server.createContext("/", new HttpHandler {
      override def handle(exchange: HttpExchange): Unit = {
        val key = exchange.getRequestHeaders.getFirst("X-Gu-Media-Key")
        val method = exchange.getRequestMethod
        requests.synchronized {
          requests += ((method, exchange.getRequestURI.toString, key, exchange.getRequestBody.readAllBytes().toList))
        }
        val status = if (method == "GET") readStatus else if (key == "internal") internalUploadStatus else adminUploadStatus
        exchange.sendResponseHeaders(status, -1)
        exchange.close()
      }
    })
    server.start()
    try test(URI.create(s"http://127.0.0.1:${server.getAddress.getPort}"), requests)
    finally server.stop(0)
  }

  describe("UploadTierSmokeTest") {
    it("checks both keys and sends identical image bytes to the upload endpoint") {
      withServer(403, 202) { (uri, requests) =>
        val image = Array[Byte](1, 2, 3)
        UploadTierSmokeTest.run(uri, "internal", "admin", image)
        assert(requests.toList == List(
          ("GET", "/", "internal", Nil),
          ("GET", "/", "admin", Nil),
          ("POST", "/images?filename=test.jpg", "internal", image.toList),
          ("POST", "/images?filename=test.jpg", "admin", image.toList)
        ))
      }
    }

    it("fails when a key cannot read before uploading") {
      withServer(403, 202, readStatus = 403) { (uri, requests) =>
        intercept[IllegalArgumentException] {
          UploadTierSmokeTest.run(uri, "internal", "admin", Array[Byte](1))
        }
        assert(requests.forall(_._1 == "GET"))
      }
    }

    it("fails when either upload returns an unexpected status") {
      for ((internalStatus, adminStatus) <- Seq((202, 202), (403, 403))) {
        withServer(internalStatus, adminStatus) { (uri, _) =>
          intercept[IllegalArgumentException] {
            UploadTierSmokeTest.run(uri, "internal", "admin", Array[Byte](1))
          }
        }
      }
    }
  }
}
