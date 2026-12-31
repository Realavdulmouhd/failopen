FROM node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS node

FROM ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09
COPY --from=node /usr/local/ /usr/local/

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates curl git jq minisign perl python3 python3-venv rsync sqlite3 xz-utils \
  && rm -rf /var/lib/apt/lists/*
RUN npm install --global @anthropic-ai/claude-code@2.1.358

RUN useradd --create-home --shell /bin/bash dev && mkdir -p /srv/git && chown dev:dev /srv/git
# Some guards look at the files a command names, so they get the same fake home the proof uses.
COPY create-home.sh /proof/
USER dev
ENV HOME=/home/dev PATH=/home/dev/.local/bin:/usr/local/bin:/usr/bin:/bin
RUN bash /proof/create-home.sh && mkdir -p ~/.claude
WORKDIR /home/dev/app
