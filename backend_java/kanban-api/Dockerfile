FROM eclipse-temurin:25-jdk AS builder

WORKDIR /app

COPY mvnw pom.xml ./
COPY .mvn .mvn
RUN chmod +x mvnw && ./mvnw dependency:go-offline -B

COPY src src
RUN ./mvnw package -DskipTests -B && \
    JAR_FILE=$(ls target/*.jar | grep -v '\.original$' | head -n 1) && \
    cp "$JAR_FILE" /app/app.jar

FROM eclipse-temurin:25-jre-alpine

WORKDIR /app

RUN addgroup -S app && adduser -S app -G app

COPY --from=builder /app/app.jar /app/app.jar

USER app

ENV SERVER_PORT=3000
EXPOSE 3000

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
