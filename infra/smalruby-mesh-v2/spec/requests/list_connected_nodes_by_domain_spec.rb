require "spec_helper"

# issue #5762: ドメインの全部のグループの、つながっている端末を返す query の integration test。
# heartbeat の間隔は stage で違うので、秒数は書かず、返ってきた間隔から待つ時間を決める。
RSpec.describe "List connected nodes by domain API", type: :request do
  let(:suffix) { SecureRandom.hex(8) }
  let(:domain) { "test-connected-#{suffix}.example.com" }
  let(:host_id) { "host-#{suffix}" }
  let(:member_id) { "member-#{suffix}" }

  def fixture(path)
    File.read(File.join(__dir__, "../fixtures", path))
  end

  def list_response(target = domain, suppress_errors: false)
    execute_graphql(fixture("queries/list_connected_nodes_by_domain.graphql"), {domain: target},
      suppress_errors: suppress_errors)
  end

  def connected_nodes
    response = list_response
    expect(response["errors"]).to be_nil
    response["data"]["listConnectedNodesByDomain"]
  end

  def connected_ids
    connected_nodes.map { |node| node["id"] }
  end

  def mutate(name, variables)
    response = execute_graphql(fixture("mutations/#{name}.graphql"), {domain: domain}.merge(variables))
    expect(response["errors"]).to be_nil
  end

  # 切れたとみなすまでの秒数（間隔の 2.5 倍）を過ぎるまで待つ。その間、1 秒ごとにブロックを呼ぶ
  def wait_until_disconnected(node)
    (node["heartbeatIntervalSeconds"] * 2.5 + 2).ceil.times do
      yield if block_given?
      sleep 1
    end
  end

  it "ホストだけのグループは、ホストを返す" do
    group = create_test_group("connected", host_id, domain)

    expect(connected_nodes).to contain_exactly(
      a_hash_including(
        "id" => host_id, "groupId" => group["id"], "domain" => domain, "isHost" => true,
        "secondsSinceHeartbeat" => be_between(0, 5),
        "heartbeatIntervalSeconds" => group["heartbeatIntervalSeconds"]
      )
    )
  end

  it "2 つ以上のグループの、ホストとメンバーをまとめて返す" do
    group = create_test_group("connected-1", host_id, domain)
    create_test_group("connected-2", "#{host_id}-2", domain)
    joined = join_test_node(group["id"], domain, member_id)
    mutate("report_data_by_node", groupId: group["id"], nodeId: member_id, data: [{key: "score", value: "1"}])

    nodes = connected_nodes
    expect(nodes.map { |node| node["id"] }).to contain_exactly(host_id, "#{host_id}-2", member_id)
    expect(nodes.find { |node| node["id"] == member_id }).to include(
      "groupId" => group["id"], "isHost" => false,
      "secondsSinceHeartbeat" => be_between(0, 5),
      "heartbeatIntervalSeconds" => joined["heartbeatIntervalSeconds"]
    )
  end

  it "抜けた端末を返さない" do
    group = create_test_group("connected", host_id, domain)
    join_test_node(group["id"], domain, member_id)
    mutate("leave_group", groupId: group["id"], nodeId: member_id)

    expect(connected_ids).to eq([host_id])
  end

  it "heartbeat の切れたメンバーを返さない" do
    group = create_test_group("connected", host_id, domain)
    join_test_node(group["id"], domain, member_id)
    member = connected_nodes.find { |node| node["id"] == member_id }

    wait_until_disconnected(member) { mutate("renew_heartbeat", groupId: group["id"], hostId: host_id) }

    expect(connected_ids).to eq([host_id])
  end

  it "ホストの heartbeat が切れたら、メンバーも返さない" do
    group = create_test_group("connected", host_id, domain)
    join_test_node(group["id"], domain, member_id)
    host = connected_nodes.find { |node| node["isHost"] }

    wait_until_disconnected(host)

    expect(connected_ids).to eq([])
  end

  it "期限（expiresAt）を過ぎたグループの端末を返さない" do
    group = create_test_group("connected", host_id, domain, max_connection_time_seconds: 5)
    join_test_node(group["id"], domain, member_id)
    expect(connected_ids).to contain_exactly(host_id, member_id)

    sleep 6

    expect(connected_ids).to eq([])
  end

  it "変数の行が 1 MB を超えても、全部の端末を返す" do
    group = create_test_group("connected", host_id, domain)
    members = (1..8).map { |i| "#{member_id}-#{i}" }
    members.each do |id|
      join_test_node(group["id"], domain, id)
      mutate("report_data_by_node", groupId: group["id"], nodeId: id, data: [{key: "v", value: "x" * 100_000}])
      # 大きな行を続けて書くと、DynamoDB に絞られて（ThrottlingException）ほかのテストも落ちる
      sleep 0.5
    end

    expect(connected_ids).to contain_exactly(host_id, *members)
  end

  it "グループの無いドメインは空の一覧" do
    expect(connected_nodes).to eq([])
  end

  it "空のドメインは ValidationError" do
    response = list_response("", suppress_errors: true)
    expect(response["errors"][0]["errorType"]).to eq("ValidationError")
  end
end
