import http.client
import json
import unittest
from urllib.parse import urlsplit

import support


def request(server, body=None, path="/v1/messages"):
    address = urlsplit(server.url)
    conn = http.client.HTTPConnection(address.hostname, address.port, timeout=3)
    try:
        conn.request("GET" if body is None else "POST", path, None if body is None else json.dumps(body))
        response = conn.getresponse()
        return response.status, dict(response.getheaders()), response.read()
    finally:
        conn.close()


class StandinTests(unittest.TestCase):
    def test_answers_and_requests(self):
        scripts = {"agent": ["hello", support.ToolCall("Read", {"path": "file"})],
                   "person": [support.StreamError("partial words")],
                   "default": [None, 503, support.UsageLimit()]}
        markers = {"agent": "agent marker", "person": "person marker"}
        agent = {"system": [{"type": "text", "text": "agent marker"}], "model": "test", "stream": True}
        person = {"messages": [{"role": "user", "content": "person marker"}], "stream": True}
        default = {"model": "agent marker", "stream": True}
        with support.serve(scripts, markers=markers) as server:
            self.assertEqual(urlsplit(server.url).hostname, "127.0.0.2")
            self.assertEqual(request(server, path="/api/hello")[0], 200)
            self.assertEqual(json.loads(request(server, default, "/v1/messages/count_tokens")[2]), {"input_tokens": 10})
            text = self.events(server, agent, "content_block_start content_block_delta content_block_stop")
            self.assertEqual(text[0]["message"]["model"], "test")
            self.assertEqual(text[2]["delta"], {"type": "text_delta", "text": "hello"})
            self.assertEqual(text[-2]["delta"]["stop_reason"], "end_turn")
            tool = self.events(server, agent, "content_block_start content_block_delta content_block_stop")
            block = tool[1]["content_block"]
            self.assertRegex(block.pop("id"), r"^toolu_[0-9]+$")
            self.assertEqual(block, {"type": "tool_use", "name": "Read", "input": {}})
            self.assertEqual(tool[2]["delta"]["type"], "input_json_delta")
            self.assertEqual(json.loads(tool[2]["delta"]["partial_json"]), {"path": "file"})
            self.assertEqual(tool[-2]["delta"]["stop_reason"], "tool_use")
            broken = self.events(server, person, "content_block_start content_block_delta content_block_stop", "error")
            self.assertEqual(broken[2]["delta"]["text"], "partial words")
            self.assertEqual(broken[-1]["error"]["type"], "api_error")
            self.events(server, default, "")
            status, headers, body = request(server, default)
            self.assertEqual((status, headers["Content-Type"], json.loads(body)["error"]["type"]),
                             (503, "application/json", "api_error"))
            status, headers, body = request(server, default)
            self.assertEqual((status, json.loads(body)["error"]["type"]), (429, "rate_limit_error"))
            self.assertGreater(int(headers["anthropic-ratelimit-unified-reset"]), 0)
            self.assertEqual({key: headers[key] for key in (
                "anthropic-ratelimit-unified-status", "anthropic-ratelimit-unified-representative-claim",
                "anthropic-ratelimit-unified-overage-status", "x-should-retry",
            )}, {
                "anthropic-ratelimit-unified-status": "rejected",
                "anthropic-ratelimit-unified-representative-claim": "seven_day",
                "anthropic-ratelimit-unified-overage-status": "rejected",
                "x-should-retry": "false",
            })
            roles = [None, None, "agent", "agent", "person", "default", "default", "default"]
            self.assertEqual([r.role for r in server.requests], roles)
            self.assertEqual([r.body for r in server.requests], [None, default, agent, agent, person, *[default] * 3])
            self.assertEqual(server.requests[1].path, "/v1/messages/count_tokens")

    def events(self, server, body, blocks, ending="message_delta message_stop"):
        status, headers, raw = request(server, body, "/v1/messages?beta=true")
        self.assertEqual(status, 200)
        self.assertEqual(headers["Content-Type"], "text/event-stream")
        events = []
        for frame in raw.decode().strip().split("\n\n"):
            event, data = frame.splitlines()
            payload = json.loads(data.removeprefix("data: "))
            self.assertEqual(event, "event: " + payload["type"])
            events.append(payload)
        self.assertEqual([e["type"] for e in events], f"message_start {blocks} {ending}".split())
        self.assertEqual(events[0]["message"]["content"], [])
        self.assertGreater(events[0]["message"]["usage"]["input_tokens"], 0)
        return events

    def test_exhaustion(self):
        with self.assertRaisesRegex(AssertionError, "script exhausted for default"):
            with support.serve({"default": []}) as server:
                self.assertEqual(request(server, {})[0], 500)
                self.assertEqual(len(server.requests), 1)
