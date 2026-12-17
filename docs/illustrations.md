# Материалы Folio

[К описанию проекта](../README.md)

## Изображения и шрифты

Обложки созданы для проекта с помощью ImageGen. [Маяк](../frontend/public/lighthouse.png) используется на странице библиотеки и в тренажёре. [Лист обложек](../frontend/public/covers.png) содержит шесть отдельных иллюстраций для остальных рассказов. [Знак Folio](../frontend/public/folio.svg) используется в навигации и во вкладке браузера.

Для интерфейса используется Manrope, для заголовков и текстов — Source Serif 4. Файлы шрифтов включаются в сборку из пакетов Fontsource. Копии лицензий находятся в [Manrope](licenses/manrope.txt) и [Source Serif 4](licenses/source-serif-4.txt).

## Тексты и звук

Тексты хранятся в [stories.py](../backend/app/stories.py), переводы абзацев — в [parallel.json](../frontend/src/parallel.json). Порядок рассказов и абзацев в этих файлах должен совпадать. Фразы, переводы и подсказки для тренажёра находятся в [phrases.json](../frontend/src/phrases.json).

Готовые записи синтезированы с помощью [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) через [sherpa-onnx](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/kokoro.html). В тренажёре доступны американские голоса Heart и Michael и британские Emma и Daniel. Для распознавания используется [Vosk small en-us 0.15](https://alphacephei.com/vosk/models). Сами модели скачиваются отдельно при установке.

После изменения текстов или учебных фраз остановите локальный сервер, установите Kokoro и пересоберите записи из корня проекта. Дополнительный кодировщик нужен только для этого шага.

```powershell
.\.venv\Scripts\python.exe -m pip install lameenc==1.9.0
.\.venv\Scripts\python.exe backend/prepare_samples.py
```

Скрипт переиспользует готовые фрагменты из `.checks/voice-cache`. В [пакет MP3](../backend/app/voice_samples.zip) попадают материалы библиотеки и тренажёра. Пользовательские записи в этот пакет не добавляются.
