FROM ubuntu:22.04

RUN apt-get update && \
    apt-get install -y samba openssh-server && \
    rm -rf /var/lib/apt/lists/*

# 취약한 Samba 설정: 익명 쓰기 가능 공유
RUN mkdir -p /srv/share/public /srv/share/backup && \
    chmod 777 /srv/share/public

COPY smb.conf /etc/samba/smb.conf
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 445 139

CMD ["/entrypoint.sh"]
