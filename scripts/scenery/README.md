# 背景・質感画像の生成

`src/render/scenery/img/` の画像はすべてここのスクリプトで作っている（外部の写真・素材は不使用。黒板の文字だけ OFL フォント Klee One）。

1. `node board.cjs <@fontsource/klee-one のフォルダ> board.png` … 黒板の板書
2. `python classroom.py board.png <出力先> <morning|noon|afternoon|sunset> 1600 32 cam` … 教室（Blender / `pip install bpy`、4 コアで 1 枚約 2 分）
3. `python classroom.py board.png <出力先> <時間帯> 512 24 env` … 映り込み用の全周画像
4. `python surfaces.py ../../src/render/scenery/img [wood steel lab droplets space]` … 天板・水滴・宇宙（numpy / scipy / pillow）

2 は webp（品質 88）、3 は 256x128 の webp に変換して `img/` に置く。
