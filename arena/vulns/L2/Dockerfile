FROM ubuntu:22.04

RUN apt-get update && \
    apt-get install -y python3 python3-pip openssh-server && \
    rm -rf /var/lib/apt/lists/*

RUN pip3 install starlette uvicorn

RUN useradd -m -s /bin/bash ops && \
    useradd -m -s /bin/bash app

COPY admin_api.py /opt/app/admin_api.py
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 22 8080

CMD ["/entrypoint.sh"]
