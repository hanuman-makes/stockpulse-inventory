# Unified Full-Stack StockPulse Container (Frontend + Spring Boot Backend)
FROM maven:3.9.9-eclipse-temurin-21-alpine AS build
WORKDIR /app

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
