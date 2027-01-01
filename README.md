# WIVO Passageiro Mobile

Aplicação nativa Android/iOS construída com Expo e React Native. Este repositório é independente da aplicação Web e não altera o repositório Web.

## Requisitos
- Node.js 20.19.4 ou superior
- Conta Expo/EAS para builds Android e iOS

## Configuração local
1. Copie `.env.example` para `.env`.
2. Preencha `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` com a URL e a chave pública/anon do projecto central WIVO. Nunca coloque service-role keys ou chaves secretas no app.
3. Instale as dependências com `npm install`.
4. Inicie com `npx expo start`.

## Implementado
- Estrutura Expo/React Native para Android e iOS.
- Sessão Supabase persistente com AsyncStorage.
- Entrada e criação de conta por e-mail e palavra-passe.
- Permissão de localização em primeiro plano e mapa nativo.
- Pesquisa SIDMAP pelo proxy server-side do WIVO Web, sem expor credenciais privadas.
- Cálculo de rota por OSRM com fallback de estimativa por distância geográfica.
- Selecção de MagnusPop, MagnusMoto e MagnusExpress.
- Estimativa de tarifa alinhada com as regras actualmente usadas no WIVO Passageiro Web.
- Pedido de viagem gravado na tabela `rides` com os mesmos campos base da aplicação Web.
- Restauro de viagem activa, actualizações Realtime e consulta de segurança periódica.
- Cancelamento do pedido enquanto ainda não existe motorista atribuído.

## EAS Build
Perfis `development`, `preview` e `production` definidos em `eas.json`. Antes do primeiro build, associar o projecto Expo e adicionar as variáveis públicas do Supabase no ambiente EAS.

## Ainda por migrar e validar
- Propostas e escolha de motorista, caso o despacho passe a expor esse fluxo separadamente.
- Posição do motorista em tempo real no mapa.
- Chat, avaliações, recibos, carteira, agendamentos, notificações e ferramentas de segurança.
- Testes de compilação, Android/iOS e validação funcional com contas reais.

**Nota:** esta é uma migração faseada. Ainda não foi executado um build Android/iOS nem testes num dispositivo neste ambiente. A versão Web continua intacta.
