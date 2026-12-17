# Manny Obras 2.6.0 no Android

O aplicativo híbrido inclui a interface web compilada no APK. A conta, os empreendimentos e os anexos privados usam o projeto Supabase da compilação. É preciso ter internet para entrar, consultar e salvar na nuvem. Abra a mesma obra e toque em **Atualizar obra** para obter as mudanças salvas no outro aparelho. Enquanto o aplicativo estiver aberto, conclua o lançamento antes de alternar de dispositivo.

No Galaxy Tab S6, mantenha o Android System WebView atualizado. Abra o APK assinado para instalar. O Android pode solicitar permissão de instalação para o aplicativo que abriu o arquivo. Use a mesma conta da versão web. No diário, **Tirar foto** aciona a câmera do tablet e **Documento ou ART** abre o seletor do Android. A câmera precisa gerar um JPEG de até 10 MB. O seletor também aceita arquivos de provedores de armazenamento instalados. Os downloads pedem uma pasta de destino e as ordens de serviço usam o diálogo de impressão do sistema.

## Localização e ortofotos

Ative a localização do tablet. Ao pedir sua posição no Manny, escolha se deseja permitir o acesso enquanto o aplicativo estiver em uso. O Android pode oferecer localização aproximada ou precisa. Para conferir a posição sobre a planta, prefira **Precisa** e confira a margem de erro exibida. A leitura do tablet serve de orientação em campo. Para locação de obra, use a referência topográfica do projeto.

O aplicativo pode ser usado sem conceder a permissão. Para mudar uma escolha anterior, abra **Configurações → Aplicativos → Manny Obras Campo → Permissões → Localização**. Ao sair para outro aplicativo, inclusive a câmera, o acompanhamento é interrompido. Para continuar, retorne ao Manny e solicite a posição novamente.

Para usar uma ortofoto, confira o sistema de coordenadas e o fuso UTM da planta. Escolha a imagem pelo seletor de arquivos do Android. Se houver um arquivo de posição, como `.jgw`, `.pgw`, `.tfw` ou `.wld`, escolha-o no campo separado. Se o provedor não exibir o arquivo de posição, copie-o para a pasta Downloads do tablet e abra essa pasta no seletor.

## Instalação independente no tablet

A distribuição **Manny Obras Campo** usa o pacote `br.com.evora.mannyobras.campo` e uma autoridade de câmera própria. Ela pode conviver com o Manny Obras 2.5.0 mesmo sem a antiga chave de assinatura. Entre novamente na mesma conta para recuperar as obras salvas na nuvem. A demonstração e os formulários ainda não gravados ficam no aplicativo anterior.

## Compilação

Use Linux com Bash 4+, Python 3, zip, JDK 17, Node.js compatível com o projeto e Android SDK com a plataforma 35 e Build Tools 35.0.0. No diretório raiz, defina `ANDROID_HOME`, `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` no ambiente de compilação. Use somente a chave pública do mesmo projeto Supabase da versão web. Nunca inclua credenciais de servidor no cliente.

```bash
npm ci
npm run build
MANNY_ANDROID_VARIANT=campo bash android/build.sh /tmp/Manny-unsigned.apk
```

O script copia a distribuição em uma pasta temporária, valida os tipos de arquivo e gera o domínio permitido a partir do bundle. Ele aceita `ANDROID_JAR` e `BUILD_TOOLS` para locais alternativos do SDK. Para testar uma compilação isolada sem configuração de nuvem, use `MANNY_ANDROID_ALLOW_DEMO=1` apenas em desenvolvimento.

Assine com a chave de distribuição mantida pela empresa. Informe o caminho em `KEYSTORE` e use a senha solicitada pelo assinador. Guarde a chave e a senha fora do repositório.

```bash
tools="$ANDROID_HOME/build-tools/35.0.0"
apk=/tmp/Manny-Obras-Campo-2.6.0.apk
"$tools/apksigner" sign --ks "$KEYSTORE" --out "$apk" /tmp/Manny-unsigned.apk
"$tools/apksigner" verify --verbose --print-certs "$apk"
"$tools/zipalign" -c 4 "$apk"
"$tools/aapt2" dump badging "$apk"
```

Para atualizar **Manny Obras Campo**, mantenha `MANNY_ANDROID_VARIANT=campo` e sua chave de assinatura. Omitir a variável gera o pacote original `br.com.evora.mannyobras`, cuja atualização exige a chave da versão 2.5.0. Incremente o `versionCode` e recompile quando a interface mudar. Os dados compartilhados são atualizados pela nuvem, enquanto as novas versões da interface exigem a instalação do APK atualizado.

## Isolamento e conferência

A página é servida internamente por HTTPS em `appassets.androidplatform.net`. Apenas arquivos locais podem executar scripts. O cliente acessa o domínio específico da obra no Supabase. A integração Autodesk permanece desativada no tablet. O APK delega a câmera ao sistema com acesso temporário a uma foto e usa o seletor do sistema para as importações e exportações. A interface Android fornece `MannyAndroid.saveFile(nome, tipo, base64)` e `MannyAndroid.printDocument()`.

O manifesto declara `INTERNET`, `ACCESS_COARSE_LOCATION` e `ACCESS_FINE_LOCATION`. O GPS é opcional. A origem local é conferida antes de conceder acesso a `navigator.geolocation.getCurrentPosition` e `watchPosition`. O WebView não memoriza a decisão de acesso ao site. Em `onStop`, o Android sinaliza `manny-background` para que a interface interrompa a leitura com `clearWatch`, desabilita a localização do WebView e pausa a página. Não há permissão nem serviço para rastreamento em segundo plano.

Antes de distribuir uma nova versão, confira no aparelho em retrato e paisagem o login, a abertura de um empreendimento de teste, o registro com foto e ART, a aprovação, o painel de consumo, o download do PDF e a impressão. Atualize a mesma obra na web para conferir o lançamento. Edite na web e atualize no tablet para confirmar o caminho inverso.

Teste também a abertura sem pedido de localização, a recusa, a permissão aproximada, a precisa e o GPS desligado. Com o acompanhamento ativo, abra a câmera, volte e confira que a posição exige nova ativação. Verifique a importação da ortofoto e de seu arquivo de posição.
