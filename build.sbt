import play.sbt.PlayImport.PlayKeys._
import sbt.Package.FixedTimestamp
import sbtassembly.AssemblyPlugin.autoImport._

import scala.sys.process._
import scala.util.control.NonFatal
import scala.collection.JavaConverters._

import com.typesafe.sbt.packager.debian.JDebPackaging
import com.typesafe.sbt.packager.docker.{Cmd, DockerPlugin}
import com.typesafe.sbt.packager.archetypes.scripts.AshScriptPlugin

// We need to keep the timestamps to allow caching headers to work as expected on assets.
// The below should work, but some problem in one of the plugins (possible the play plugin? or sbt-web?) causes
// the option not to be passed correctly
//   ThisBuild / packageTimestamp := Package.keepTimestamps
// Setting as a packageOption seems to bypass that problem, wherever it lies
ThisBuild / packageOptions += FixedTimestamp(Package.keepTimestamps)

// Currently multiple modules depend on scala-java8-compat, some on 0.8.x, 0.9.x and 1.x.y
// These may be binary incompatible, but force the checker to accept them
// In the future, check if this override can be removed
ThisBuild / libraryDependencySchemes +=
  "org.scala-lang.modules" %% "scala-java8-compat" % VersionScheme.Always

lazy val jacksonVersion = "2.21.7"
lazy val jacksonAnnotationsVersion = "2.21"
lazy val guavaVersion = "33.7.2-jre"
lazy val snappyJavaVersion = "1.1.10.9"
lazy val jacksonOverrides = Seq(
  "com.fasterxml.jackson.core" % "jackson-core",
  "com.fasterxml.jackson.core" % "jackson-databind",
  "com.fasterxml.jackson.dataformat" % "jackson-dataformat-cbor",
  "com.fasterxml.jackson.datatype" % "jackson-datatype-jdk8",
  "com.fasterxml.jackson.datatype" % "jackson-datatype-jsr310",
  "com.fasterxml.jackson.module" % "jackson-module-parameter-names",
  "com.fasterxml.jackson.module" %% "jackson-module-scala"
).map(_ % jacksonVersion) ++ Seq(
  "com.fasterxml.jackson.core" % "jackson-annotations" % jacksonAnnotationsVersion
)

val commonSettings = Seq(
  scalaVersion := "2.13.18",
  description := "grid",
  organization := "com.gu",
  version := "0.1",
  scalacOptions ++= Seq("-feature", "-deprecation", "-language:higherKinds", "-Xfatal-warnings", "-release:25"),

  // The Java SDK uses CBOR protocol
  // We use localstack in TEST. Kinesis in localstack uses kinesislite which requires CBOR to be disabled
  // This is likely go away soon, see https://github.com/localstack/localstack/issues/1930
  Test / envVars := Map("AWS_CBOR_DISABLE" -> "true"),

  Test / testOptions ++= Seq(Tests.Argument(TestFrameworks.ScalaTest, "-o"), Tests.Argument(TestFrameworks.ScalaTest, "-u", "logs/test-reports")),
  libraryDependencies ++= Seq(
    "org.scalatest" %% "scalatest" % "3.2.19" % Test,
    "org.scalatestplus.play" %% "scalatestplus-play" % "7.0.2" % Test,
    "org.scalatestplus" %% "mockito-3-4" % "3.1.4.0" % Test,
    "org.mockito" % "mockito-core" % "2.18.0" % Test,
    "org.scalamock" %% "scalamock" % "5.1.0" % Test,
  ),
  // The tests do not use Play's browser integration or its legacy LZ4 dependency.
  excludeDependencies ++= Seq(
    ExclusionRule(organization = "io.fluentlenium"),
    ExclusionRule(organization = "net.sourceforge.htmlunit"),
    ExclusionRule(organization = "org.eclipse.jetty"),
    ExclusionRule(organization = "org.lz4"),
  ),
  dependencyOverrides ++= jacksonOverrides ++ Seq(
    "com.google.guava" % "guava" % guavaVersion,
    "org.xerial.snappy" % "snappy-java" % snappyJavaVersion,
    "ch.qos.logback" % "logback-classic" % "1.5.34",
    "ch.qos.logback" % "logback-core" % "1.5.34",
    "com.github.luben" % "zstd-jni" % "1.5.6-4",
    "com.squareup.wire" % "wire-compiler" % "6.3.0",
    "com.squareup.wire" % "wire-runtime" % "6.3.0",
    "com.squareup.wire" % "wire-schema" % "6.3.0",
    "io.opentelemetry" % "opentelemetry-api" % "1.67.0",
    "io.opentelemetry" % "opentelemetry-context" % "1.67.0",
    "org.apache.kafka" % "kafka-clients" % "3.9.2",
    "org.json" % "json" % "20260719",
    "org.apache.commons" % "commons-lang3" % "3.18.0",
    "commons-io" % "commons-io" % "2.21.0",
    "commons-beanutils" % "commons-beanutils" % "1.11.0",
    "org.apache.commons" % "commons-compress" % "1.27.1",
  ),

  Compile / doc / sources := Seq.empty,
  Compile / packageDoc / publishArtifact := false
)

//Common projects to all organizations
lazy val commonProjects: Seq[sbt.ProjectReference] = Seq(commonLib, restLib, auth, collections, cropper, imageLoader, imageCachePurger, leases, thrall, kahuna, metadataEditor, usage, mediaApi)
lazy val e2eServiceProjects: Seq[sbt.ProjectReference] = Seq(auth, collections, cropper, imageLoader, kahuna, leases, mediaApi, metadataEditor, thrall)
lazy val e2eStage = taskKey[Seq[File]]("Stage the services required by the E2E test stack")

lazy val root = project("grid", path = Some("."))
  .aggregate((maybeBBCLib.toList ++ commonProjects):_*)
  .settings(
    e2eStage := (Universal / stage)
      .all(ScopeFilter(inProjects(e2eServiceProjects: _*)))
      .value
  )

addCommandAlias("runAll", "all auth/run media-api/run thrall/run image-loader/run metadata-editor/run kahuna/run collections/run cropper/run usage/run leases/run")
addCommandAlias("runMinimal", "all auth/run media-api/run kahuna/run")

// Required to allow us to run more than four play projects in parallel from a single SBT shell
Global / concurrentRestrictions := Seq(
  Tags.limit(Tags.CPU, Math.max(1, java.lang.Runtime.getRuntime.availableProcessors - 1)),
  Tags.limit(Tags.Test, 1),
  Tags.limitAll(12)
)

val awsSdkVersion = "1.12.797"
val awsSdkV2Version = "2.54.13"
val elastic4sVersion = "8.19.1"
val awsKclVersion = "3.5.4"
val okHttpVersion = "3.12.1"

val bbcBuildProcess: Boolean = System.getenv().asScala.get("BUILD_ORG").contains("bbc")

//BBC specific project, it only gets compiled when bbcBuildProcess is true
lazy val bbcProject = project("bbc").dependsOn(restLib % "compile->compile;test->test")

val maybeBBCLib: Option[sbt.ProjectReference] = if(bbcBuildProcess) Some(bbcProject) else None

lazy val commonLib = project("common-lib").settings(
  libraryDependencies ++= Seq(
    "com.gu" %% "editorial-permissions-client" % "7.0.0",
    "com.gu" %% "pan-domain-auth-play_3-0" % "22.0.0",
    "com.gu" %% "panda-hmac-play_3-0" % "22.0.0",
    "software.amazon.awssdk" % "iam" % awsSdkV2Version,
    "software.amazon.awssdk" % "s3" % awsSdkV2Version,
    "software.amazon.awssdk" % "sns" % awsSdkV2Version,
    "software.amazon.awssdk" % "sqs" % awsSdkV2Version,
    "software.amazon.awssdk" % "kinesis" % awsSdkV2Version,
    "software.amazon.awssdk" % "imds" % awsSdkV2Version,
    "nl.gn0s1s" %% "elastic4s-core" % elastic4sVersion,
    "nl.gn0s1s" %% "elastic4s-client-esjava" % elastic4sVersion,
    "nl.gn0s1s" %% "elastic4s-domain" % elastic4sVersion,
    "com.gu" %% "hmac-headers" % "2.0.1",
    "com.gu" %% "thrift-serializer" % "5.0.8",
    "org.scalaz" %% "scalaz-core" % "7.3.8",
    "org.im4java" % "im4java" % "1.4.0",
    "app.photofox.vips-ffm" % "vips-ffm-core" % "1.9.9",
    "com.gu" % "kinesis-logback-appender" % "2.1.3",
    "net.logstash.logback" % "logstash-logback-encoder" % "5.0",
    logback, // play-logback; needed when running the scripts
    "com.typesafe.scala-logging" %% "scala-logging" % "3.9.2",
    "org.scalacheck" %% "scalacheck" % "1.14.0",
    // needed to parse conditional statements in `logback.xml`
    // i.e. to only log to disk in DEV
    // see: https://logback.qos.ch/setup.html#janino
    "org.codehaus.janino" % "janino" % "3.0.6",
    "org.playframework" %% "play-json-joda" % "3.0.4",
    "org.scanamo" %% "scanamo" % "2.0.0",
    // declare explicit dependency on desired version of aws sdk v2 dynamo
    "software.amazon.awssdk" % "dynamodb" % awsSdkV2Version,
    "software.amazon.awssdk" % "dynamodb-enhanced" % awsSdkV2Version,
    "software.amazon.awssdk" % "cloudwatch" % awsSdkV2Version,
    // declare explicit dependency on desired version of aws sdk v2 bedrock runtime
    "software.amazon.awssdk" % "bedrockruntime" % awsSdkV2Version,
    "software.amazon.awssdk" % "s3vectors" % awsSdkV2Version,
    "software.amazon.awssdk" % "secretsmanager" % awsSdkV2Version,
    ws,
    // A transient dependency added to evict vulnerable versions
    "at.yawk.lz4" % "lz4-java" % "1.11.4",
    "org.testcontainers" % "elasticsearch" % "1.21.4" % Test,
  ),
)

lazy val restLib = project("rest-lib").settings(
  libraryDependencies ++= Seq(
    playCore,
    filters,
    pekkoHttpServer,
    "io.sentry" % "sentry" % "8.58.0",
  ),
).dependsOn(commonLib % "compile->compile;test->test")

lazy val auth = playProject("auth", 9011)

lazy val collections = playProject("collections", 9010)
  .settings(
    libraryDependencies += "com.github.blemale" %% "scaffeine" % "5.3.0"
  )

lazy val cropper = playProject("cropper", 9006, extraApkPackages = imageToolingPackages)

lazy val imageLoader = playProject("image-loader", 9003, extraApkPackages = imageToolingPackages).settings(
  libraryDependencies ++= Seq(
    "org.apache.tika" % "tika-core" % "3.2.3",
    "com.drewnoakes" % "metadata-extractor" % "2.19.0"
  ),
  Universal / mappings ++= Seq(
    file("image-loader/cmyk.icc") -> "cmyk.icc",
    file("image-loader/facebook-TINYsRGB_c2.icc") -> "facebook-TINYsRGB_c2.icc",
    file("image-loader/grayscale.icc") -> "grayscale.icc",
    file("image-loader/srgb.icc") -> "srgb.icc"
  )
)

lazy val imageCachePurger = project("image-cache-purger").settings(
  libraryDependencies ++= Seq(
    "com.amazonaws" % "aws-lambda-java-core" % "1.4.0",
    "com.amazonaws" % "aws-lambda-java-events" % "3.16.1",
    "com.fasterxml.jackson.core" % "jackson-databind" % jacksonVersion,
    "software.amazon.awssdk" % "secretsmanager" % awsSdkV2Version,
  ),
  assembly / assemblyJarName := "image-cache-purger.jar",
  assembly / assemblyMergeStrategy := {
    case PathList("META-INF", "versions", _, "module-info.class") => MergeStrategy.discard
    case "META-INF/io.netty.versions.properties" => MergeStrategy.concat
    case path => (assembly / assemblyMergeStrategy).value(path)
  },
  assembly / test := {},
)

lazy val kahuna = playProject("kahuna", 9005).settings(
  pipelineStages := Seq(digest, gzip)
)

lazy val leases = playProject("leases", 9012)

lazy val mediaApi = playProject("media-api", 9001, extraApkPackages = imageToolingPackages)
  .dependsOn(commonLib % "compile;test->test")
  .settings(
    libraryDependencies ++= Seq(
      "org.apache.commons" % "commons-email" % "1.5",
      "com.gu" %% "content-api-client-default" % "32.0.0",
      "com.gu" %% "content-api-client-aws" % "1.0.1",
      "software.amazon.awssdk" % "sts" % awsSdkV2Version,
      "org.parboiled" %% "parboiled" % "2.1.7",
      "org.http4s" %% "http4s-core" % "0.23.35",
      "com.github.blemale" %% "scaffeine" % "5.3.0"
    )
  )

lazy val metadataEditor = playProject("metadata-editor", 9007)

lazy val thrall = playProject("thrall", 9002)
  .dependsOn(commonLib % "compile;test->test")
  .settings(
    pipelineStages := Seq(digest, gzip),
    libraryDependencies ++= Seq(
      "org.codehaus.groovy" % "groovy-json" % "3.0.7",
      "software.amazon.kinesis" % "amazon-kinesis-client" % awsKclVersion,
      // explicit dependencies on kinesis and dynamodb to upgrade the versions used by kcl
      "software.amazon.awssdk" % "kinesis" % awsSdkV2Version,
      "software.amazon.awssdk" % "dynamodb" % awsSdkV2Version,
      "com.gu" %% "kcl-pekko-stream" % "0.1.4",
      "org.testcontainers" % "elasticsearch" % "1.19.2" % Test,
      "com.google.protobuf" % "protobuf-java" % "3.19.6"
    ),
    dependencyOverrides ++= Seq(
      "org.apache.pekko" %% "pekko-stream" % "1.0.3"
    )
  )

lazy val usage = playProject("usage", 9009).settings(
  libraryDependencies ++= Seq(
    "com.gu" %% "content-api-client-default" % "32.0.0",
    "com.gu" %% "content-api-client-aws" % "1.0.1",
    "io.reactivex" %% "rxscala" % "0.27.0",
    "software.amazon.kinesis" % "amazon-kinesis-client" % awsKclVersion,
    // explicit dependencies on kinesis and dynamodb to upgrade the versions used by kcl
    "software.amazon.awssdk" % "kinesis" % awsSdkV2Version,
    "software.amazon.awssdk" % "dynamodb" % awsSdkV2Version,
    "com.google.protobuf" % "protobuf-java" % "3.19.6"
  ),
)

lazy val scripts = project("scripts")
  .dependsOn(commonLib)
  .enablePlugins(JavaAppPackaging, UniversalPlugin)
  .settings(
    libraryDependencies ++= Seq(
      // V2 of the AWS SDK as it's easier to use for scripts and won't leak to the rest of the project from here
      "software.amazon.awssdk" % "s3" % awsSdkV2Version,
      "software.amazon.awssdk" % "dynamodb" % awsSdkV2Version,
      // bump jcommander explicitly as AWS SDK is pulling in a vulnerable version
      "com.beust" % "jcommander" % "1.75",
      "org.apache.commons" % "commons-compress" % "1.27.1",
      "com.github.plokhotnyuk.jsoniter-scala" %% "jsoniter-scala-core" % "2.6.4"
    )
  )

def project(projectName: String, path: Option[String] = None): Project =
  Project(projectName, file(path.getOrElse(projectName)))
    .settings(commonSettings)

def maybeLocalGit(): Option[String] = {
  try {
    Some("git rev-parse HEAD".!!.trim)
  } catch {
    case NonFatal(e) => None
  }
}

val buildInfo = Seq(
  buildInfoKeys := Seq[BuildInfoKey](
    name,
    BuildInfoKey.constant("gitCommitId", Option(System.getenv("BUILD_VCS_NUMBER")) orElse maybeLocalGit() getOrElse "unknown")
  ),
  buildInfoPackage := "utils.buildinfo",
  buildInfoOptions := Seq(
    BuildInfoOption.Traits("com.gu.mediaservice.lib.management.BuildInfo"),
    BuildInfoOption.ToJson
  )
)

// im4java calls identify and convert directly for TIFFs; GraphicsMagick does not supply them.
val imageToolingPackages = Seq("graphicsmagick", "imagemagick", "exiftool", "vips", "pngquant")

def dockerSettings(projectName: String, extraApkPackages: Seq[String]) = Seq(
  Docker / defaultLinuxInstallLocation := s"/usr/share/$projectName",
  dockerBaseImage := "amazoncorretto:25-alpine",
  dockerExposedPorts := Seq(9000),
  Docker / version := sys.env.getOrElse("BUILD_NUMBER", "DEV"),
  dockerCommands := {
    // Patch vulnerabilities in the amazoncorretto image, see https://github.com/corretto/corretto-docker#security
    val apkInstall = (s"apk -U upgrade --no-cache" +: (if (extraApkPackages.nonEmpty) Seq(s"apk add --no-cache ${extraApkPackages.mkString(" ")}") else Nil)).mkString(" && ")

    dockerCommands.value.flatMap {
      case from @ Cmd("FROM", args @ _*) if args.last.equalsIgnoreCase("mainstage") => Seq(from, Cmd("RUN", apkInstall))
      case command => Seq(command)
    }
  }
)

def playProject(projectName: String, port: Int, path: Option[String] = None, extraApkPackages: Seq[String] = Nil): Project = {
  val commonProject = project(projectName, path)
    .enablePlugins(PlayScala, JDebPackaging, SystemdPlugin, BuildInfoPlugin, DockerPlugin, AshScriptPlugin)
    .dependsOn(restLib)
    .settings(commonSettings ++ buildInfo ++ dockerSettings(projectName, extraApkPackages) ++ Seq(
      playDefaultPort := port,
      debianPackageDependencies := Seq("java25-runtime-headless"),
      Linux / maintainer := "Guardian Developers <dig.dev.software@theguardian.com>",
      Linux / packageSummary := description.value,
      packageDescription := description.value,

      bashScriptEnvConfigLocation := Some("/etc/environment"),
      Debian / makeEtcDefault := None,
      Debian / packageBin := {
        val originalFileName = (Debian / packageBin).value
        val (base, ext) = originalFileName.baseAndExt
        val newBase = base.replace(s"_${version.value}_all","")
        val newFileName = file(originalFileName.getParent) / s"$newBase.$ext"
        IO.move(originalFileName, newFileName)
        println(s"Renamed $originalFileName to $newFileName")
        newFileName
      },
      Universal / mappings ++= Seq(
        file("common-lib/src/main/resources/application.conf") -> "conf/application.conf",
        file("common-lib/src/main/resources/logback.xml") -> "conf/logback.xml"
      ),
      Universal / javaOptions ++= Seq(
        "-Dpidfile.path=/dev/null",
        s"-Dconfig.file=/usr/share/$projectName/conf/application.conf",
        s"-Dlogger.file=/usr/share/$projectName/conf/logback.xml"
      )
    ))
  //Add the BBC library dependency if defined
  maybeBBCLib.fold(commonProject){commonProject.dependsOn(_)}
}
