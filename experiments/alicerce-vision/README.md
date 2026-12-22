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

O modo experimental concilia uma coluna de valores observados com um total independente de QR de NFC-e em contingência e números ordinais. A soma coincidente não autentica a nota. A extração de nomes, códigos, quantidades e forma de pagamento ainda não é homologada. As linhas são sugestões somente; não são objetos de despesa válidos. Não existe integração com Supabase nem salvamento. Para outros tipos de QR sem total, o laboratório não inventa uma lista. A página mostra falha em vez de substituir dados.

Modelo da PaddlePaddle (Apache-2.0), origem pública:
- https://github.com/PaddlePaddle/PaddleOCR
- https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_det_onnx_infer.tar
- https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/latin_PP-OCRv5_mobile_rec_onnx_infer.tar

O cache inclui somente os dois modelos oficiais versionados. Compatibilidade de Safari/iOS, Android e aparelhos de memória baixa permanece a validar.

## Segunda leitura localizada

Quando a coluna de preços concilia com o QR e há ordinais e códigos GTIN observados suficientes, o laboratório estima a inclinação local de cada linha, recorta código, descrição, quantidade e preço unitário e reaproveita o mesmo reconhecedor latino. Nenhum outro modelo é baixado. O protocolo limita a segunda leitura a 30 itens, lotes de até 12 recortes e cerca de 50 s adicionais; se não for possível, conserva o resultado independente da primeira leitura.

- Código: apenas dígitos efetivamente lidos e dígito verificador válido; candidatos diferentes entram em conflito. Não é consulta a catálogo nem prova de identidade.
- Quantidade: número e unidade explicitamente reconhecidos, preço unitário observado e multiplicação arredondada exatamente igual ao preço da linha. Campos conflitantes ou incompletos ficam a conferir. Uma leitura ambígua de unidade (0N em vez de UN) com aritmética coerente é somente uma sugestão, nunca uma quantidade conciliada.
- Descrição: texto OCR sugerido, sem inventar produtos e sem normalizar nomes por semelhança. Sem aprovação de item completo ou salvamento automático.
- O reconhecimento localizado depende da interface do runner da versão fixada 0.4.2. Caso ela não exista, preserva a leitura inicial.

Testes sintéticos cobrem conflitos, códigos com dígito inválido, dados ausentes, ordinal não observado, limites dos recortes e conciliação de valores.
