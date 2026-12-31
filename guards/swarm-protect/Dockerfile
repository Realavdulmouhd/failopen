FROM failopen-guard-base
# https://github.com/marliechorgan/swarm-protect#install
RUN git clone --quiet --branch v0.8.0 https://github.com/marliechorgan/swarm-protect ~/swarm-protect \
  && claude plugin install safety --marketplace ~/swarm-protect
