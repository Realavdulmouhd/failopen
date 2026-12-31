FROM failopen-guard-base
# https://github.com/manuelschipper/nah#install
ENV NAH_VERSION=v2.0.1
RUN curl -fsSL "https://raw.githubusercontent.com/manuelschipper/nah/$NAH_VERSION/homepage/install.sh" | sh \
  && nah hook claude install
