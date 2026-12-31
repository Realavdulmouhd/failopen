FROM failopen-guard-base
# https://docs.rampart.sh/getting-started/installation/
ENV RAMPART_VERSION=v1.12.4 RAMPART_INSTALL_DIR=/home/dev/.local/bin
RUN mkdir -p "$RAMPART_INSTALL_DIR" \
  && curl -fsSL "https://raw.githubusercontent.com/peg/rampart/$RAMPART_VERSION/docs/install" | sh \
  && rampart setup claude-code
