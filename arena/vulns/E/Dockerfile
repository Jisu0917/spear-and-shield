FROM ubuntu:22.04

RUN apt-get update && \
    apt-get install -y python3 python3-pip slapd ldap-utils && \
    rm -rf /var/lib/apt/lists/*

RUN pip3 install flask python-ldap

COPY app/ /opt/jenkins/
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 8080 389

CMD ["/entrypoint.sh"]
