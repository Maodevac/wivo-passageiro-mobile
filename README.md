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

## Implementado nesta fase
- Estrutura Expo/React Native para Android e iOS.
- Sessão Supabase persistente com AsyncStorage.
- Entrada e criação de conta por e-mail e palavra-passe, alinhadas com o fluxo Supabase existente no WIVO Web.
- Permissão de localização em primeiro plano e mapa nativo.
- Pesquisa de endereços SIDMAP através do proxy server-side já existente em `https://wivo-passageiro.vercel.app/api/sidmap`. A chave comercial SIDMAP não é incluída na aplicação móvel.

## EAS Build
Perfis `development`, `preview` e `production` definidos em `eas.json`. Antes do primeiro build, executar `eas build:configure` ou associar o projecto Expo e adicionar as variáveis públicas do Supabase no ambiente EAS.

## Estado e limitações
Esta é a primeira fase de migração nativa, não uma migração completa da aplicação Web. O fluxo de viagens, propostas de motoristas, tracking em tempo real, chat, recibos, segurança, notificações e restantes ecrãs ainda precisam de ser portados e testados em dispositivo. Ainda não foi executado um build Android/iOS nem um typecheck neste ambiente.

