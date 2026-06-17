from fastapi import FastAPI, WebSocket

app = FastAPI()

@app.websocket("/ws/{room_id}/{user_id}")
async def ws_test(websocket: WebSocket, room_id: str, user_id: str):
    await websocket.accept()
    await websocket.send_json({"msg": "hello", "room": room_id, "user": user_id})
    await websocket.close()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("test_minimal:app", host="127.0.0.1", port=8002)
