FROM failopen-guard-base
# https://github.com/Dicklesworthstone/destructive_command_guard#installation
# The long value is the project's public signing key, as printed in its README.
ENV DCG_TAG=v0.18.1
RUN base="https://github.com/Dicklesworthstone/destructive_command_guard/releases/download/$DCG_TAG" \
  && cd "$(mktemp -d)" \
  && curl -fsSLO "$base/install.sh" -fsSLO "$base/install.sh.minisig" \
  && minisign -Vm install.sh -x install.sh.minisig -P RWSoYi6NXJWzaRs1mJmOwwXrZfPWcq6MXnQlNMLBYKzlIQTLwuVQG6uO \
  && bash install.sh --version "$DCG_TAG" --require-minisign --easy-mode
