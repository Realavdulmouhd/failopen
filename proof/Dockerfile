FROM ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl git perl python3 rsync sqlite3 \
  && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --shell /bin/bash dev && mkdir -p /srv/git && chown dev:dev /srv/git

COPY fixtures/ /proof/
RUN chmod -R go-w /proof && su dev -c 'bash /proof/create-home.sh'

WORKDIR /home/dev/app
CMD ["sleep", "infinity"]
