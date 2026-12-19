data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"]
  filter { name = "name"; values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"] }
  filter { name = "virtualization-type"; values = ["hvm"] }
}

resource "aws_key_pair" "main" {
  key_name   = "${var.project_name}-key"
  public_key = var.ssh_public_key
}

resource "aws_security_group" "main" {
  name        = "${var.project_name}-sg"
  description = "Restricted SSH and project NodePorts"

  ingress { description = "SSH from administrator IP"; from_port = 22; to_port = 22; protocol = "tcp"; cidr_blocks = [var.public_ip_cidr] }
  ingress { description = "Frontend NodePort"; from_port = 30080; to_port = 30080; protocol = "tcp"; cidr_blocks = ["0.0.0.0/0"] }
  ingress { description = "AI Agent NodePort"; from_port = 30081; to_port = 30081; protocol = "tcp"; cidr_blocks = ["0.0.0.0/0"] }
  ingress { description = "HTTPS temporary access"; from_port = 443; to_port = 443; protocol = "tcp"; cidr_blocks = ["0.0.0.0/0"] }
  egress { from_port = 0; to_port = 0; protocol = "-1"; cidr_blocks = ["0.0.0.0/0"] }
}

resource "aws_instance" "k3s" {
  ami                         = data.aws_ami.ubuntu.id
  instance_type               = var.instance_type
  key_name                    = aws_key_pair.main.key_name
  vpc_security_group_ids      = [aws_security_group.main.id]
  associate_public_ip_address = true
  monitoring                  = false

  root_block_device {
    volume_size = var.root_volume_gb
    volume_type = "gp3"
    encrypted   = true
  }

  tags = { Name = "${var.project_name}-k3s", Project = var.project_name }
}
