FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      curl \
      git \
      jq \
      openssh-client \
      openssh-server \
      procps \
      ripgrep \
      sudo \
      tini \
 && rm -rf /var/lib/apt/lists/* \
 && rm -f /etc/ssh/ssh_host_* \
 && useradd --create-home --home-dir /home/orca --shell /bin/bash orca \
 && echo 'orca ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/orca \
 && chmod 0440 /etc/sudoers.d/orca

# Git identity and repo safe.directory for workspace checkouts.
RUN git config --system user.name "hongmaple0820" \
 && git config --system user.email "hongmaple0820@gmail.com" \
 && git config --system --add safe.directory '*'

COPY 99-orca.conf /etc/ssh/sshd_config.d/99-orca.conf
COPY orca-docker-ssh-entrypoint /usr/local/bin/orca-docker-ssh-entrypoint
COPY orca-git-askpass.sh /usr/local/bin/orca-git-askpass
RUN chmod 0755 /usr/local/bin/orca-docker-ssh-entrypoint /usr/local/bin/orca-git-askpass \
 && printf '%s\n' 'if [ -f "$HOME/.ssh/environment" ]; then set -a; . "$HOME/.ssh/environment"; set +a; fi' >> /home/orca/.profile \
 && chown orca:orca /home/orca/.profile

# Coding agent CLI (installed root-side; sign-in state lives under /home/orca).
RUN npm install -g @anthropic-ai/claude-code@2.1.351 --no-audit --no-fund \
 && npm cache clean --force \
 && claude --version

WORKDIR /home/orca
ENTRYPOINT ["/usr/local/bin/orca-docker-ssh-entrypoint"]
