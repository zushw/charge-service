---
name: draw-diagrams
effort: medium
description: Draws flows, architectures, sequences and data models in Excalidraw and keeps the editable source in the repository. Use ALWAYS before drawing a diagram, and when the human asks to draw, sketch or "show me how it works", or when a plan or a document needs a picture of how parts connect.
---

# Draw diagrams

A diagram is drawn in **Excalidraw**, through the Excalidraw tool connected to the session.

## Steps

1. **Read what the drawing is about.** Every box and arrow stands for something in the code or in a
   document of this repository. Done when each one can be pointed to by file.
2. **Draw it in the conversation** with the Excalidraw tool, one question per diagram: how work
   flows, what calls what, what happens in which order. More than about a dozen boxes is two
   diagrams.
3. **Show it to the human** and adjust.
4. **If it is to stay**, save the editable `.excalidraw` source under `docs/diagrams/`, with an
   exported `.svg` beside it for the documents to show, and open the image to check that nothing
   overlaps or points nowhere. The two change in the same commit.

**No Excalidraw tool in the session:** say so and ask the human to connect it. A drawing in another
format is made only on their yes.

## When NOT to use

- A list or a table says it as well.
- The picture is a screen of the product — that is the skill `screen-prototypes`.

## What to load

The files the diagram depicts, and the document that will show it.
