### <n> · <title> — **<when, relative to the deploy: before / together with / after / decision of the human>**

| | |
|---|---|
| **What to run** | `<the exact command, and where: inside the container, against which database>` |
| **Which** | <the migration, script or setting by its exact identifier, and what it creates or changes> |
| **What breaks if it is forgotten** | <the concrete symptom, and whether it is silent — "nothing, until X" is the dangerous answer and is written as such> |
| **How to verify it ran** | `<a command whose output proves it — typically "rerun and the count has to be 0", or a schema query>` |
| **Order** | <migration → deploy of the code → (later, and only if the human wants) enabling the flag> |
