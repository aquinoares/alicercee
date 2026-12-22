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
