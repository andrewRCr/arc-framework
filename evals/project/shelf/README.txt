# shelf

A command-line list of the books you own and who has borrowed them.

    shelf add "The Dispossessed"
    shelf lend 1 Priya
    shelf return 1
    shelf list

Data lives in one JSON file, `~/.shelf.json`, or the path in `SHELF_FILE`.
