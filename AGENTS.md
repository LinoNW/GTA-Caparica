# Regras para AI e colaboradores

Este é um jogo inspirado em GTA feito em equipa. Várias pessoas (e AIs) trabalham em paralelo, por isso segue SEMPRE estas regras.

## Antes de começar
1. Corre `git pull origin main` para ter a versão mais recente.
2. Vê os Issues abertos no GitHub. Só pega num que NÃO tenha Assignee.
3. Atribui-te ao Issue: `gh issue edit NUMERO --add-assignee @me`
4. Cria um branch novo a partir do main: `git checkout -b nome/descricao-curta`

## Enquanto trabalhas
- Nunca faças commit direto no `main`.
- Mexe só nos ficheiros/pastas do teu Issue. Se precisares de alterar algo fora disso, avisa o utilizador primeiro.
- Não renomeies nem movas ficheiros existentes sem autorização.
- Commits pequenos e frequentes, com mensagens claras.
- Se encontrares um bug noutra área, cria um Issue novo em vez de o corrigires.

## Quando acabas
1. `git push -u origin nome-do-branch`
2. Abre um Pull Request: `gh pr create --fill` e escreve `Closes #NUMERO` na descrição.
3. Não faças merge tu próprio. Alguém da equipa revê.

## Estrutura do projeto
(Preencher: o que cada pasta contém, como correr o jogo, que linguagem/motor se usa.)
