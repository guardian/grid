FROM ubuntu:focal
MAINTAINER The Guardian

ENV DEBIAN_FRONTEND=noninteractive
RUN (apt-get -o APT::Update::Error-Mode=any -o Acquire::http::Timeout=10 -o Acquire::Retries=1 update || \
    (sed -i -e 's|http://archive.ubuntu.com/ubuntu/|http://azure.archive.ubuntu.com/ubuntu/|g' \
            -e 's|http://security.ubuntu.com/ubuntu/|http://azure.archive.ubuntu.com/ubuntu/|g' /etc/apt/sources.list && \
     apt-get -o APT::Update::Error-Mode=any -o Acquire::http::Timeout=10 -o Acquire::Retries=1 update)) && \
    apt-get --yes install \
    nginx \
    nginx-extras


# forward request and error logs to docker log collector
RUN ln -sf /dev/stdout /var/log/nginx/access.log
RUN ln -sf /dev/stderr /var/log/nginx/error.log

VOLUME ["/var/cache/nginx"]

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
