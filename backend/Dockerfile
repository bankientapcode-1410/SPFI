# ==========================================
# Multi-stage Dockerfile for Spring Boot Core
# ==========================================

# Stage 1: Build JAR with Maven (BuildKit cache mount keeps /root/.m2 across rebuilds)
FROM maven:3.9.13-eclipse-temurin-25-alpine AS builder
WORKDIR /app
COPY pom.xml .
COPY src ./src
RUN --mount=type=cache,id=smartpc-m2,target=/root/.m2 \
    mvn package -DskipTests -B

# Stage 2: Runtime Image with JRE 25 Alpine
FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
RUN addgroup -S spring && adduser -S spring -G spring
USER spring:spring

COPY --from=builder /app/target/smartpc-backend-*.jar app.jar

EXPOSE 8080
ENTRYPOINT ["java", "-XX:+UseG1GC", "-XX:MaxRAMPercentage=75.0", "-jar", "app.jar"]
