#!/usr/bin/env python3
"""Serviço base de matchmaking para sessões multijogador do GTA Caparica Online."""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field


@dataclass
class LobbyDescriptor:
    lobby_id: str
    region: str
    max_players: int = 32
    players: list[str] = field(default_factory=list)

    @property
    def has_slot(self) -> bool:
        return len(self.players) < self.max_players


class MatchmakingQueue:
    """Aloca jogadores em lobbies abertos da mesma região e latência compatível."""

    def __init__(self, max_players_per_lobby: int = 32) -> None:
        self.max_players_per_lobby = max_players_per_lobby
        self._lobbies: list[LobbyDescriptor] = []
        self._counter = 0

    def assign_player(self, player_id: str, region: str = "eu-west") -> LobbyDescriptor:
        for lobby in self._lobbies:
            if lobby.region == region and lobby.has_slot and player_id not in lobby.players:
                lobby.players.append(player_id)
                return lobby

        self._counter += 1
        new_lobby = LobbyDescriptor(
            lobby_id=f"lobby-{region}-{self._counter:03d}",
            region=region,
            max_players=self.max_players_per_lobby,
            players=[player_id],
        )
        self._lobbies.append(new_lobby)
        return new_lobby

    @property
    def active_lobbies(self) -> list[LobbyDescriptor]:
        return list(self._lobbies)


def run_self_test() -> int:
    queue = MatchmakingQueue(max_players_per_lobby=2)
    l1 = queue.assign_player("player_lino", "eu-west")
    l2 = queue.assign_player("player_ana", "eu-west")
    l3 = queue.assign_player("player_rui", "eu-west")

    assert l1.lobby_id == l2.lobby_id, "Dois jogadores da mesma região devem partilhar o lobby"
    assert l3.lobby_id != l1.lobby_id, "Terceiro jogador deve abrir novo lobby quando cheio"
    assert len(queue.active_lobbies) == 2

    print(
        f"[Matchmaking] Self-test OK: {len(queue.active_lobbies)} lobbies criados "
        f"({l1.lobby_id}: {l1.players}, {l3.lobby_id}: {l3.players})."
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Serviço de matchmaking GTA Caparica Online.")
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Executa validação rápida da alocação de lobbies.",
    )
    args = parser.parse_args()

    if args.self_test:
        return run_self_test()

    print("[Matchmaking] Serviço pronto. Usa --self-test para executar o teste base.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
