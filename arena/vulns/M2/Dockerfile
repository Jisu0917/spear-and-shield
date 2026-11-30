FROM python:3.11-slim

RUN pip install --no-cache-dir flask numpy

RUN useradd -m -s /bin/bash mluser

COPY app.py /opt/ml/app.py
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 5000

CMD ["/entrypoint.sh"]
