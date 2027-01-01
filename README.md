# WIVO Passageiro Mobile

Aplicação nativa Android/iOS construída com Expo e React Native. Este repositório é independente da aplicação Web.

## Requisitos
- Node.js 20.19.4 ou superior
- Expo CLI via `npx expo`
- Conta Expo/EAS para builds Android e iOS

## Configuração
1. Copie `.env.example` para `.env`.
2. Preencha `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` com a URL e a chave pública/anon do projecto Supabase do WIVO Passageiro. Nunca coloque service-role keys no app.
3. Instale dependências: `npm install`.
4. Inicie: `npx expo start`.

## Estado actual
- Base Expo/React Native criada.
- Persistência de sessão Supabase configurada com AsyncStorage.
- Ecrã inicial de autenticação e mapa nativo de arranque.
- Próximas integrações: fluxo completo de autenticação/OTP já usado pelo WIVO, SIDMAP, pesquisa de destino, estimativa, pedido e acompanhamento de viagem.

A versão Web não é alterada por este repositório.
