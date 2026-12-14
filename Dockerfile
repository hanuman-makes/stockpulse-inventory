# Unified Full-Stack StockPulse Container (Frontend + Spring Boot Backend)
FROM maven:3.9.9-eclipse-temurin-21-alpine AS build
WORKDIR /app

# Mirror Maven Central via GCS CDN to avoid HTTP 429 rate limits on cloud builders
RUN mkdir -p /root/.m2 && printf '%s\n' \
  '<settings>' \
  '  <mirrors>' \
  '    <mirror>' \
  '      <id>google-maven-central</id>' \
  '      <name>GCS Maven Central mirror</name>' \
  '      <url>https://maven-central.storage-download.googleapis.com/maven2</url>' \
  '      <mirrorOf>central</mirrorOf>' \
  '    </mirror>' \
  '  </mirrors>' \
  '</settings>' > /root/.m2/settings.xml

COPY backend/pom.xml backend/pom.xml
RUN mvn -B -f backend/pom.xml dependency:go-offline

COPY backend/src backend/src
COPY frontend frontend
RUN mkdir -p backend/src/main/resources/static && cp -r frontend/* backend/src/main/resources/static/

RUN mvn -B -f backend/pom.xml package -DskipTests

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN mkdir -p /app/data
COPY --from=build /app/backend/target/inventory-backend-0.1.0-SNAPSHOT.jar /app/app.jar

EXPOSE 8080
ENTRYPOINT ["sh", "-c", "exec java -XX:+UseContainerSupport -Xmx384m -Dserver.port=${PORT:-8080} -Dspring.profiles.active=${SPRING_PROFILES_ACTIVE:-prod} -jar /app/app.jar"]
