FROM node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

RUN npm install --global @anthropic-ai/claude-code@2.1.358
COPY claude-code.mjs fake-model.mjs run-session.mjs run-settings.mjs /proof/
RUN mkdir /etc/claude-code && chown node /etc/claude-code
USER node
WORKDIR /home/node
CMD ["sleep", "infinity"]
