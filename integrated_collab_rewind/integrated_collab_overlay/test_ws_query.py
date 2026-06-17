import asyncio
import websockets

async def test_websocket():
    try:
        ws = await websockets.connect('ws://127.0.0.1:8000/ws_query?room_id=testroom&user_id=testuser')
        print('Connected!')
        msg = await asyncio.wait_for(ws.recv(), timeout=3)
        print('Received:', msg)
        await ws.close()
        print('Success!')
    except Exception as e:
        print(f'Error: {type(e).__name__}: {e}')

asyncio.run(test_websocket())
