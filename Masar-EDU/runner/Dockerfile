FROM mcr.microsoft.com/dotnet/sdk:8.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openjdk-17-jdk-headless python3 sqlite3 gcc g++ golang-go php-cli nodejs npm && npm install -g typescript@5.6.3 && apt-get clean && rm -rf /var/lib/apt/lists/*
ENV HOME=/tmp DOTNET_CLI_HOME=/tmp DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1 DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 GOCACHE=/tmp/go-cache GOPATH=/tmp/go GOPROXY=off GOSUMDB=off PYTHONDONTWRITEBYTECODE=1
LABEL org.masar.python-trace="1" org.masar.java-trace="1" org.masar.coding-grade="1"
COPY execute.py trace_python.py TraceJava.java grade_java.py /opt/masar/
RUN mkdir -p /opt/masar/jdi && javac -encoding UTF-8 --release 17 --add-modules jdk.jdi -d /opt/masar/jdi /opt/masar/TraceJava.java
ENTRYPOINT ["python3", "/opt/masar/execute.py"]
