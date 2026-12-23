# Alicerce Vision — laboratório experimental

Leitura local de notas, sem integração com o banco de dados, sem upload de imagens e sem cadastramento de gastos. Usa PP-OCRv5 Mobile, reconhecimento de alfabeto latino, PaddleOCR.js 0.4.2 e ONNX Runtime Web 1.24.3 com CPU/WASM.

## Executar

```sh
npm ci --ignore-scripts
npm test
npm run dev
```

`npm run build` prepara os artefatos e gera `dist/`. O aplicativo baixa o motor apenas após a seleção de uma imagem. O build obtém os modelos oficiais com SHA-256 fixado; o navegador baixa os artefatos da mesma origem, confere integridade e guarda apenas os modelos no CacheStorage. O processamento ocorre em Worker com uma thread. Não inclua fotos, OCR bruto, chaves fiscais de clientes ou resultados de contas no repositório.

## Evidência e limite

O modo experimental concilia uma coluna de valores observados com um total independente de QR de NFC-e em contingência e números ordinais. A soma coincidente não autentica a nota. A extração de nomes, códigos e quantidades continua sujeita à conferência; a forma de pagamento não é inferida. O laboratório não salva nada; o aplicativo principal transforma evidências conciliadas em rascunho da Alícia e salva somente após confirmação explícita, usando o fluxo financeiro já existente. Para outros tipos de QR sem total, o laboratório não inventa uma lista. A página mostra falha em vez de substituir dados.

Modelo da PaddlePaddle (Apache-2.0), origem pública:
- https://github.com/PaddlePaddle/PaddleOCR
- https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_det_onnx_infer.tar
- https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/latin_PP-OCRv5_mobile_rec_onnx_infer.tar

O cache inclui somente os dois modelos oficiais versionados. Compatibilidade de Safari/iOS, Android e aparelhos de memória baixa permanece a validar.

## Segunda leitura localizada

Quando a coluna de preços concilia com o QR e há ordinais e códigos GTIN observados suficientes, o laboratório estima a inclinação local de cada linha, recorta código, descrição, quantidade e preço unitário e reaproveita o mesmo reconhecedor latino. Nenhum outro modelo é baixado. O protocolo limita a segunda leitura a 30 itens, lotes de até 12 recortes e duas primeiras observações por campo (até 36 s), uma leitura de código/nome adicional apenas se necessária (até 7 s), recortes de quantidades e preços pendentes (até 18 s), e até duas passagens de 8 s para número e unidade separados. O limite conjunto entre lotes é 62 s e cada lote tem timeout limitado ao tempo restante; isso não inclui preparo da imagem, carregamento dos modelos ou a leitura espacial. Se um lote falhar, conserva as observações anteriores.

- Código: apenas dígitos efetivamente lidos e dígito verificador válido; candidatos diferentes entram em conflito. Não é consulta a catálogo nem prova de identidade.
- Quantidade: número e unidade explicitamente reconhecidos, preço unitário observado e multiplicação arredondada exatamente igual ao preço da linha. Campos conflitantes ou incompletos ficam a conferir. Uma leitura ambígua de unidade (0N em vez de UN) com aritmética coerente é somente uma sugestão, nunca uma quantidade conciliada. A revisão pode pré-preencher a sugestão quando o preço unitário foi observado, a multiplicação confere e não há conflito; exige confirmação do usuário.
- Descrição: texto OCR sugerido. A ponte do aplicativo expande abreviações explícitas, conserva o texto original durante a revisão e pode sugerir um nome repetido quando códigos válidos e texto corroboram, ou quando duas descrições independentes coincidem e a única diferença é um glifo de tipo genérico conhecido. Não copia códigos, quantidades, sabores, pesos ou valores. Nomes anteriormente confirmados pelo próprio usuário podem ser sugeridos por GTIN exato se não houver conflito. O marcador nameReviewed só é persistido em produtos explicitamente conferidos. Sem aprovação automática.
- O reconhecimento localizado depende da interface do runner da versão fixada 0.4.2. Caso ela não exista, preserva a leitura inicial.

Testes sintéticos cobrem conflitos, códigos com dígito inválido, dados ausentes, ordinal não observado, limites dos recortes e conciliação de valores.

O dicionário local não é uma base externa de GTIN. Novos nomes confirmados ficam no histórico privado de produtos da conta; não há treinamento global, armazenamento de fotos nem novas APIs.

## Refinamento dirigido de quantidade

Quando o texto completo da linha mostra um número de três casas decimais e uma unidade ambígua (0N), o motor recorta número e unidade separadamente. Exige duas leituras de número iguais e duas de unidade explícita em recortes distintos, com limiares de confiança, concordância com o prefixo efetivamente observado e ausência de concorrentes aceitos. A multiplicação com o preço unitário continua obrigatória para conciliação. Não usa o preço total para escolher um candidato nem copia quantidades entre linhas. Outros campos explicitamente observados sem conflito podem ser sugeridos individualmente no formulário mesmo se a linha estiver incompleta. Campos em conflito permanecem em branco, sem aprovação implícita ou salvamento automático.

## V6 — quatro complementos, sem servidor adicional

- **Scanic 1.8.0 (MIT)**: detector clássico e correção de perspectiva, carregado sob demanda. Requer geometria válida, confiança mínima, tamanho e proporção plausíveis. A imagem original é lida primeiro; imagem corrigida só pode substituir uma leitura que não conciliou quando ela própria conciliar com o QR independente. Evita aplicar uma segunda correção geométrica ao recorte de Scanic.
- **UVDoc**: arquivo ONNX de 31.7 MB, pesos fixados por SHA-256, autorização de uso Apache-2.0 do export publicado por Monkt. Executa local em Worker, somente após recorte seguro, com limite de pixels, tempo e memória. A comparação é experimental no laboratório; não é acionada no fluxo normal da Alícia. Não reconstruir caracteres inexistentes nem substituir uma leitura original conciliada.
- **Ocrs**: modelo CRNN de Robert Knight, ONNX 9.7 MB, pesos não modificados CC BY-SA 4.0. Executa inferência local com ORT/WASM e decodificação CTC; somente campos pendentes ancorados em ordinais observados, até 18 recortes. Os resultados adicionais são sugestões rotuladas, não se misturam com as pontuações do PaddleOCR, não alteram dados conciliados e jamais são gravados automaticamente. Descarrega o Worker principal antes de carregar o modelo auxiliar. O reconhecimento é restrito ao alfabeto latino do modelo e não possui garantia de português.
- **Open Food Facts**: consulta voluntária de um código com dígito verificador válido no formulário de conferência. O aviso de consentimento precede qualquer consulta; envia somente código, identificação do aplicativo e dados técnicos de conexão, sem foto, chave fiscal, valores, data ou identificação da conta. Resposta com código diferente é rejeitada; nome sugerido só entra no formulário com ação explícita. Dados ODbL atribuídos no formulário. A consulta de API depende da disponibilidade/CORS e da política de identificação do navegador; na falha, exibe acesso direto ao catálogo. Nenhuma base privada é enviada ou mesclada com o catálogo.

O laboratório permite comparar a geometria mesmo quando a imagem original conciliou, sem substituir o resultado original. O fluxo de revisão usa Scanic somente como alternativa e Ocrs para sugestões de campos pendentes. Os dois modelos auxiliares são hospedados como arquivos estáticos da mesma origem, integridade conferida e cache separado; nenhum upload de foto nem servidor contratado. O build acrescenta aproximadamente 41.4 MB de pesos aos artefatos; os downloads são sob demanda.

Teste de imagem real em Chromium: 13 valores conciliados (R$ 99,93), 8 quantidades, 10 códigos válidos. Scanic e UVDoc executaram, mas na primeira comparação não conciliaram; o leitor original foi preservado. Ocrs sugeriu mais um preço unitário (sem marcar como verificado). A disponibilidade do catálogo em rede real ainda precisa ser validada; teste automatizado com resposta simulada protege validação e consentimento. Não há medição em celular nem corpus representativo.
