plugins {
    java
}

group = "pl.polskiemc"
version = "1.0.0"

repositories {
    mavenCentral()
    maven("https://repo.papermc.io/repository/maven-public/")
}

dependencies {
    // Kompilacja pod Paper 26.2; API dostarcza serwer w runtime.
    compileOnly("io.papermc.paper:paper-api:26.2.build.+")
}

java {
    toolchain.languageVersion.set(JavaLanguageVersion.of(25))
}

tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    options.release.set(25)
}

tasks.jar {
    archiveBaseName.set("POLSKIEMC-TierAuth")
}

// JAR trafia do plugin/build/libs/ po wykonaniu: gradle build
